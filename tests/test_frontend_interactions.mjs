import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Minimal DOM mock for testing real Orbit ES modules without external deps.
class MockClassList {
    constructor(el) {
        this.el = el;
        this._set = new Set();
    }
    _syncFromString(str) {
        this._set = new Set(String(str || '').split(/\s+/).filter(Boolean));
    }
    _syncToEl() {
        this.el._className = [...this._set].join(' ');
    }
    add(...tokens) {
        for (const t of tokens) if (t) this._set.add(t);
        this._syncToEl();
    }
    remove(...tokens) {
        for (const t of tokens) this._set.delete(t);
        this._syncToEl();
    }
    toggle(token, force) {
        const has = this._set.has(token);
        const shouldAdd = force === undefined ? !has : Boolean(force);
        if (shouldAdd) this._set.add(token);
        else this._set.delete(token);
        this._syncToEl();
        return shouldAdd;
    }
    contains(token) {
        return this._set.has(token);
    }
}

class MockElement {
    constructor(tagName = 'div', id = '') {
        this.tagName = tagName.toUpperCase();
        this.id = id;
        this.dataset = {};
        this._className = '';
        this.classList = new MockClassList(this);
        this._innerHTML = '';
        this._textContent = '';
        this.children = [];
        this.parentNode = null;
        this.disabled = false;
        this.title = '';
        this.value = '';
        this.style = {};
        this._attrs = {};
        this._listeners = new Map();
    }
    get className() {
        return this._className;
    }
    set className(val) {
        this._className = String(val || '');
        this.classList._syncFromString(this._className);
    }
    get innerHTML() {
        return this._innerHTML;
    }
    set innerHTML(val) {
        this._innerHTML = String(val || '');
        if (!this._innerHTML) this.children = [];
    }
    get textContent() {
        if (this.children.length > 0 && !this._textContent) {
            return this.children.map(c => c.textContent).join('');
        }
        return this._textContent || this._innerHTML.replace(/<[^>]*>/g, '');
    }
    set textContent(val) {
        const s = String(val ?? '');
        this._textContent = s;
        this._innerHTML = s
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
    setAttribute(name, value) {
        this._attrs[name] = String(value);
        if (name === 'id') this.id = String(value);
        if (name === 'class') this.className = String(value);
        if (name.startsWith('data-')) {
            const key = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
            this.dataset[key] = String(value);
        }
    }
    getAttribute(name) {
        return this._attrs[name] ?? null;
    }
    get options() {
        return this.children.filter(c => c.tagName === 'OPTION');
    }
    focus() {}
    click() {
        this._clicked = true;
    }
    reset() {}
    appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        return child;
    }
    remove() {
        if (!this.parentNode) return;
        this.parentNode.children = this.parentNode.children.filter(c => c !== this);
        this.parentNode = null;
    }
    addEventListener(type, fn) {
        if (!this._listeners.has(type)) this._listeners.set(type, []);
        this._listeners.get(type).push(fn);
    }
    dispatchEvent(type, event = {}) {
        const listeners = this._listeners.get(type) || [];
        for (const fn of listeners) {
            fn({ target: this, ...event });
        }
    }
    closest(selector) {
        if (selector === '[data-action]' && this.dataset.action) return this;
        if (this.parentNode) return this.parentNode.closest(selector);
        return null;
    }
    querySelector(selector) {
        if (selector === 'svg, i' && this.id === 'gcalSyncBtn') {
            return elements.get('gcalSyncIcon') || null;
        }
        return null;
    }
    querySelectorAll(selector) {
        if (selector === 'option[data-custom-notify="true"]') {
            return this.children.filter(
                c => c.tagName === 'OPTION' && (c.dataset.customNotify === 'true' || c.getAttribute('data-custom-notify') === 'true')
            );
        }
        if (selector === 'tr[data-habit-id]') {
            return [...this._innerHTML.matchAll(/<tr\s+data-habit-id="([^"]+)"/g)].map(m => {
                const el = new MockElement('tr');
                el.dataset.habitId = m[1];
                return el;
            });
        }
        if (selector === '[data-mobile-habit-id]') {
            return [...this._innerHTML.matchAll(/data-mobile-habit-id="([^"]+)"/g)].map(m => {
                const el = new MockElement('div');
                el.dataset.mobileHabitId = m[1];
                return el;
            });
        }
        if (selector === '[data-action="set-badges-tab"]') {
            return this.children.filter(c => c.dataset.action === 'set-badges-tab');
        }
        return [];
    }
}

const elements = new Map();
function ensureElement(id, tag = 'div', className = '') {
    if (!elements.has(id)) {
        const el = new MockElement(tag, id);
        if (className) el.className = className;
        elements.set(id, el);
    }
    return elements.get(id);
}

// Register elements required by matrix.js and main.js
const headerRow = ensureElement('matrixHeaderRow', 'tr');
const matrixBody = ensureElement('habitMatrixBody', 'tbody');
const mobileCards = ensureElement('habitMobileCards', 'div');
const emptyState = ensureElement('emptyHabitsState', 'div', 'hidden');
ensureElement('habitCountBadge', 'span');
ensureElement('matrixTitle', 'span');
ensureElement('currentDateDisplay', 'p');
ensureElement('weekRangeLabel', 'span');
ensureElement('nextWeekBtn', 'button');
ensureElement('resetWeekBtn', 'button', 'hidden');
ensureElement('categoryFilterBar', 'div');
ensureElement('viewWeekBtn', 'button');
ensureElement('viewMonthBtn', 'button');
ensureElement('gcalStatusBar', 'section');
ensureElement('gcalStatusDot', 'span');
ensureElement('gcalStatusLabel', 'span');
ensureElement('gcalStatusHint', 'span', 'hidden');
const gcalSyncBtn = ensureElement('gcalSyncBtn', 'button');
gcalSyncBtn.dataset.action = 'sync-gcal';
const gcalSyncBtnLabel = ensureElement('gcalSyncBtnLabel', 'span');
const gcalSyncIcon = ensureElement('gcalSyncIcon', 'i');
const toastContainer = ensureElement('toastContainer', 'div');
const habitActionModal = ensureElement('habitActionModal', 'div', 'hidden');
ensureElement('actionModalTitle', 'h3');
ensureElement('actionModalSubtitle', 'p');
const actionModalBody = ensureElement('actionModalBody', 'div');
const backupModal = ensureElement('backupModal', 'div', 'hidden');
const restoreConfirmPanel = ensureElement('restoreConfirmPanel', 'div', 'hidden');
const restoreBackupFileInput = ensureElement('restoreBackupFileInput', 'input');
const confirmRestoreBtn = ensureElement('confirmRestoreBtn', 'button');
const restorePreviewCategories = ensureElement('restorePreviewCategories', 'span');
const restorePreviewHabits = ensureElement('restorePreviewHabits', 'span');
const restorePreviewCompletions = ensureElement('restorePreviewCompletions', 'span');
const restorePreviewMedals = ensureElement('restorePreviewMedals', 'span');
const mockCreatedLinks = [];

const docListeners = new Map();
const winListeners = new Map();

globalThis.localStorage = {
    _data: new Map(),
    getItem(k) { return this._data.get(k) ?? null; },
    setItem(k, v) { this._data.set(k, String(v)); },
    removeItem(k) { this._data.delete(k); }
};

globalThis.document = {
    visibilityState: 'visible',
    documentElement: new MockElement('html'),
    body: new MockElement('body'),
    getElementById(id) { return elements.get(id) ?? null; },
    createElement(tag) {
        const el = new MockElement(tag);
        if (String(tag).toLowerCase() === 'a') mockCreatedLinks.push(el);
        return el;
    },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    addEventListener(type, fn) {
        if (!docListeners.has(type)) docListeners.set(type, []);
        docListeners.get(type).push(fn);
    },
    dispatchClick(target) {
        const listeners = docListeners.get('click') || [];
        for (const fn of listeners) {
            fn({ target });
        }
    }
};

globalThis.window = {
    addEventListener(type, fn) {
        if (!winListeners.has(type)) winListeners.set(type, []);
        winListeners.get(type).push(fn);
    },
    confirm() { return true; },
    lucide: { createIcons() {} }
};

// Suppress polling interval and toast auto-dismiss timers from keeping Node alive
const origSetInterval = globalThis.setInterval;
const origSetTimeout = globalThis.setTimeout;
globalThis.setInterval = () => 0;
globalThis.setTimeout = () => 0;

// Mock fetch for main.js lifecycle test
let mockHabits = [];
let mockGCalStatus = { configured: true, connected: true, synced_count: 0, last_error: null };
let syncHandler = async () => ({ created: 0, updated: 0, deleted: 0, errors: 0 });
let toggleHandler = async () => ({ completed: true });
let reorderHandler = async body => ({ updated: (body.habit_ids || []).length, order: [] });
let restDayHandler = async (habitId, body) => ({
    habit_id: habitId,
    date: body.date,
    active: Boolean(body.active),
    rest_dates: body.active ? [body.date] : [],
    current_streak: 3,
    best_streak: 5,
    streak_unit: 'days',
    display_badge: body.active ? 'Rest' : null
});
let restDayAllHandler = async body => ({
    date: body.date,
    active: Boolean(body.active),
    updated_count: mockHabits.length
});
let exportHandler = async () => ({
    categories: [{ name: 'Health' }],
    habits: [{ id: 1, name: 'Run' }],
    completions: [{ habit_id: 1, completed_date: '2026-11-28' }],
    medal_history: [{ habit_id: 1, tier_id: 'spark' }]
});
let importHandler = async payload => ({
    categories_imported: (payload.categories || []).length,
    habits_imported: (payload.habits || []).length,
    completions_imported: (payload.completions || []).length,
    medal_history_imported: (payload.medal_history || []).length
});

globalThis.fetch = async (url, options = {}) => {
    const path = String(url);
    if (path === '/api/logs/rest-day-all' && options.method === 'POST') {
        const body = JSON.parse(options.body || '{}');
        const payload = await restDayAllHandler(body);
        return {
            ok: true,
            status: 200,
            async json() { return payload; },
            async text() { return JSON.stringify(payload); }
        };
    }
    if (path === '/api/export') {
        const payload = await exportHandler();
        return {
            ok: true,
            status: 200,
            async json() { return payload; },
            async text() { return JSON.stringify(payload); }
        };
    }
    if (path === '/api/import' && options.method === 'POST') {
        const body = JSON.parse(options.body || '{}');
        const payload = await importHandler(body);
        return {
            ok: true,
            status: 200,
            async json() { return payload; },
            async text() { return JSON.stringify(payload); }
        };
    }
    const restDayMatch = path.match(/^\/api\/habits\/(\d+)\/rest-day$/);
    if (restDayMatch && options.method === 'POST') {
        const body = JSON.parse(options.body || '{}');
        const payload = await restDayHandler(Number(restDayMatch[1]), body);
        return {
            ok: true,
            status: 200,
            async json() { return payload; },
            async text() { return JSON.stringify(payload); }
        };
    }
    if (path === '/api/habits/reorder' && options.method === 'POST') {
        const body = JSON.parse(options.body || '{}');
        const payload = await reorderHandler(body);
        return {
            ok: true,
            status: 200,
            async json() { return payload; },
            async text() { return JSON.stringify(payload); }
        };
    }
    if (path === '/api/logs' && options.method === 'POST') {
        const payload = await toggleHandler(JSON.parse(options.body || '{}'));
        return {
            ok: true,
            status: 200,
            async json() { return payload; },
            async text() { return JSON.stringify(payload); }
        };
    }
    if (path.startsWith('/api/gcal/sync') && options.method === 'POST') {
        const payload = await syncHandler();
        return {
            ok: true,
            status: 200,
            async json() { return payload; },
            async text() { return JSON.stringify(payload); }
        };
    }
    if (path.startsWith('/api/gcal/status')) {
        return {
            ok: true,
            status: 200,
            async json() { return mockGCalStatus; }
        };
    }
    if (path.startsWith('/api/habits')) {
        return {
            ok: true,
            status: 200,
            async json() { return mockHabits.map(h => ({ ...h, completed_dates: [...(h.completed_dates || [])] })); }
        };
    }
    if (path.startsWith('/api/stats')) {
        return {
            ok: true,
            status: 200,
            async json() { return null; }
        };
    }
    if (path.startsWith('/api/categories')) {
        return {
            ok: true,
            status: 200,
            async json() { return [{ id: 1, name: 'Health', label: 'Health' }]; }
        };
    }
    throw new Error(`Unexpected fetch: ${path}`);
};

function makeWeekDays(todayKey) {
    const [y, m, d] = todayKey.split('-').map(Number);
    const today = new Date(y, m - 1, d, 12, 0, 0);
    const day = today.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    const monday = new Date(today);
    monday.setDate(today.getDate() + diff);
    return Array.from({ length: 7 }, (_, i) => {
        const dt = new Date(monday);
        dt.setDate(monday.getDate() + i);
        return dt;
    });
}

function getDesktopRowIds() {
    return [...matrixBody.innerHTML.matchAll(/<tr\s+data-habit-id="([^"]+)"/g)].map(m => Number(m[1]));
}

function getMobileCardIds() {
    return [...mobileCards.innerHTML.matchAll(/data-mobile-habit-id="([^"]+)"/g)].map(m => Number(m[1]));
}

async function flushMicrotasks(ticks = 6) {
    for (let i = 0; i < ticks; i += 1) {
        await new Promise(resolve => setImmediate(resolve));
    }
}

function lastToastText() {
    const last = toastContainer.children[toastContainer.children.length - 1];
    return last ? last.textContent : '';
}

const { renderMatrix } = await import('../frontend/js/ui/matrix.js?v=i35');
const { toDateKey, getTodayNoon, addDays } = await import('../frontend/js/dates.js?v=i35');

const todayKey = toDateKey(getTodayNoon());
const weekDays = makeWeekDays(todayKey);

const completedHabit = {
    id: 1,
    name: 'Morning Run',
    category: 'Health',
    emoji: '🏃',
    color: 'emerald',
    habit_type: 'positive',
    target_per_week: 7,
    completed_dates: [todayKey],
    current_streak: 3,
    best_streak: 5,
    streak_unit: 'days',
    sync_to_calendar: false
};

const incompleteHabit = {
    id: 2,
    name: 'Read 20 Pages',
    category: 'Mind',
    emoji: '📚',
    color: 'indigo',
    habit_type: 'positive',
    target_per_week: 7,
    completed_dates: [],
    current_streak: 0,
    best_streak: 4,
    streak_unit: 'days',
    sync_to_calendar: false
};

// 1. All habits render in both desktop and mobile views; empty state handles zero habits
renderMatrix([completedHabit, incompleteHabit], weekDays, todayKey, 'week');
assert.deepEqual(getDesktopRowIds(), [1, 2], 'desktop should show all habits');
assert.deepEqual(getMobileCardIds(), [1, 2], 'mobile should show all habits');
assert.equal(emptyState.classList.contains('hidden'), true);

renderMatrix([], weekDays, todayKey, 'week');
assert.deepEqual(getDesktopRowIds(), [], 'desktop should be empty with zero habits');
assert.deepEqual(getMobileCardIds(), [], 'mobile should be empty with zero habits');
assert.equal(emptyState.classList.contains('hidden'), false, '#emptyHabitsState should be visible');

// 2. Simulate #gcalSyncBtn click lifecycle via real main.js
mockHabits = [completedHabit, incompleteHabit];
await import('../frontend/js/main.js?v=i35');
for (const fn of winListeners.get('DOMContentLoaded') || []) {
    fn();
}
await flushMicrotasks();

assert.equal(gcalSyncBtn.disabled, false);

// 2a. In-flight state + 0/0/0/0 with 0 habits enabled for Calendar
let resolveSync;
syncHandler = () => new Promise(resolve => { resolveSync = resolve; });
document.dispatchClick(gcalSyncBtn);
assert.equal(gcalSyncBtn.disabled, true, '#gcalSyncBtn should be disabled while syncing');
assert.equal(gcalSyncBtnLabel.textContent, 'Syncing...', 'button label should show Syncing...');
assert.equal(gcalSyncIcon.classList.contains('animate-spin'), true, 'icon should spin while syncing');

resolveSync({ created: 0, updated: 0, deleted: 0, errors: 0 });
await flushMicrotasks();
assert.equal(gcalSyncBtn.disabled, false, '#gcalSyncBtn should re-enable after resolution');
assert.equal(gcalSyncBtnLabel.textContent, 'Sync Now');
assert.equal(gcalSyncIcon.classList.contains('animate-spin'), false);
assert.equal(lastToastText(), 'All synced — 0 habits enabled for Calendar');

// 2b. 0/0/0/0 with >=1 habit enabled for Calendar
mockHabits = [completedHabit, { ...incompleteHabit, sync_to_calendar: true }];
syncHandler = async () => ({ created: 0, updated: 0, deleted: 0, errors: 0 });
document.dispatchClick(gcalSyncBtn);
await flushMicrotasks();
assert.equal(lastToastText(), 'Calendar already up to date');

// 2c. Non-zero sync response
syncHandler = async () => ({ created: 2, updated: 1, deleted: 0, errors: 0 });
document.dispatchClick(gcalSyncBtn);
await flushMicrotasks();
assert.equal(lastToastText(), 'Synced: 2 created, 1 updated, 0 deleted');

// 2d. Rejection re-enables button, logs error, and shows toast
const origConsoleError = console.error;
const loggedErrors = [];
console.error = (...args) => loggedErrors.push(args);
syncHandler = async () => { throw new Error('Token expired'); };
document.dispatchClick(gcalSyncBtn);
await flushMicrotasks();
console.error = origConsoleError;

assert.equal(gcalSyncBtn.disabled, false, '#gcalSyncBtn should re-enable after rejection');
assert.equal(gcalSyncBtnLabel.textContent, 'Sync Now');
assert.equal(gcalSyncIcon.classList.contains('animate-spin'), false);
assert.equal(lastToastText(), 'Token expired');
assert.equal(loggedErrors.length, 1, 'should log [Orbit GCal Sync] error');

// 3. Notify before <select>: preset value (15) and non-preset custom value (20)
const notifySelect = ensureElement('habitNotifyBeforeInput', 'select');
for (const val of ['0', '5', '10', '15', '30', '45', '60', '120']) {
    const opt = new MockElement('option');
    opt.value = val;
    opt.textContent = val === '0' ? 'At start time' : `${val} min before`;
    notifySelect.appendChild(opt);
}
const syncToggle = ensureElement('habitSyncCalendarToggle', 'input');
syncToggle.checked = true;
const timeInput = ensureElement('habitReminderTimeInput', 'input');
timeInput.value = '08:30';
const durationInput = ensureElement('habitDurationInput', 'input');
durationInput.value = '30';

const { setNotifyBeforeValue, getGCalFormPayload } = await import('../frontend/js/ui/modal.js?v=i35');

setNotifyBeforeValue(notifySelect, 15);
assert.equal(notifySelect.value, '15', 'preset 15 should select cleanly');
assert.equal(notifySelect.querySelectorAll('option[data-custom-notify="true"]').length, 0, 'preset should not inject custom option');
assert.equal(getGCalFormPayload().reminder_minutes_before, 15);

setNotifyBeforeValue(notifySelect, 20);
assert.equal(notifySelect.value, '20', 'custom 20 should be selected');
const customOpts = notifySelect.querySelectorAll('option[data-custom-notify="true"]');
assert.equal(customOpts.length, 1, 'should inject exactly one custom option');
assert.equal(customOpts[0].value, '20');
assert.equal(customOpts[0].textContent, '20 min before (custom)');
assert.equal(getGCalFormPayload().reminder_minutes_before, 20, 'getGCalFormPayload should return integer 20');

// Switching back to preset removes the previous custom option
setNotifyBeforeValue(notifySelect, 0);
assert.equal(notifySelect.value, '0');
assert.equal(notifySelect.querySelectorAll('option[data-custom-notify="true"]').length, 0, 'preset should clean up previous custom option');
assert.equal(getGCalFormPayload().reminder_minutes_before, 0);

// 4. Static CSS & HTML checks for iOS Reminder Time overflow fix
const stylesCss = readFileSync(new URL('../frontend/styles.css', import.meta.url), 'utf8');
const timeRuleMatch = stylesCss.match(/\.orbit-time-input\s*\{([^}]*)\}/);
assert.ok(timeRuleMatch, '.orbit-time-input rule should exist in styles.css');
const timeRule = timeRuleMatch[1];
assert.match(timeRule, /-webkit-appearance\s*:\s*none/, '.orbit-time-input should set -webkit-appearance: none');
assert.match(timeRule, /(?:^|[\s;])appearance\s*:\s*none/, '.orbit-time-input should set appearance: none');
assert.match(timeRule, /max-width\s*:\s*100%/, '.orbit-time-input should set max-width: 100%');
assert.match(timeRule, /min-width\s*:\s*0/, '.orbit-time-input should set min-width: 0');
assert.match(timeRule, /box-sizing\s*:\s*border-box/, '.orbit-time-input should set box-sizing: border-box');

const indexHtml = readFileSync(new URL('../frontend/index.html', import.meta.url), 'utf8');
const gcalFieldsMatch = indexHtml.match(/<div\s+class="([^"]*)"\s*>\s*<label\s+for="habitSyncCalendarToggle"[\s\S]*?id="habitGCalFields"/);
assert.ok(gcalFieldsMatch, 'GCal card container wrapping #habitGCalFields should exist');
assert.match(gcalFieldsMatch[1], /\boverflow-hidden\b/, '#habitGCalFields parent should contain overflow-hidden');

// 5. All | Remaining filter cleanly removed from index.html and main.js
const mainJs = readFileSync(new URL('../frontend/js/main.js', import.meta.url), 'utf8');
for (const token of ['statusRemainingBtn', 'set-status-filter', 'allDoneEmptyState']) {
    assert.equal(indexHtml.includes(token), false, `${token} should be absent from frontend/index.html`);
    assert.equal(mainJs.includes(token), false, `${token} should be absent from frontend/js/main.js`);
}

// 6. Cache-buster ?v=i35 & #habitTimeSlotInput static checks
assert.match(indexHtml, /styles\.css\?v=i35/, 'index.html should reference styles.css?v=i35');
assert.match(indexHtml, /js\/main\.js\?v=i35/, 'index.html should reference js/main.js?v=i35');
assert.match(mainJs, /\.\/ui\/matrix\.js\?v=i35/, 'main.js should import matrix.js?v=i35');
assert.match(mainJs, /\.\/ui\/modal\.js\?v=i35/, 'main.js should import modal.js?v=i35');
assert.match(indexHtml, /<select[^>]*id="habitTimeSlotInput"[^>]*class="[^"]*\borbit-select\b[^"]*min-h-\[44px\][^"]*text-base sm:text-sm/, '#habitTimeSlotInput should use .orbit-select, min-h-[44px], and text-base sm:text-sm');

// 7. Time-slot grouping hides empty sections & orders morning -> afternoon -> evening -> anytime
const slotHabits = [
    { ...incompleteHabit, id: 10, name: 'Night Journal', time_slot: 'evening', sort_order: 0 },
    { ...completedHabit, id: 11, name: 'Stretch', time_slot: 'morning', sort_order: 0 },
    { ...incompleteHabit, id: 12, name: 'Hydrate', time_slot: 'morning', sort_order: 1 },
    { ...completedHabit, id: 13, name: 'Walk', time_slot: 'anytime', sort_order: 0 }
];
renderMatrix(slotHabits, weekDays, todayKey, 'week', { collapsedSlots: {} });
const desktopSlotHeaders = [...matrixBody.innerHTML.matchAll(/data-slot-header="([^"]+)"/g)].map(m => m[1]);
const mobileSlotSections = [...mobileCards.innerHTML.matchAll(/data-slot-section="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(desktopSlotHeaders, ['morning', 'evening', 'anytime'], 'desktop should order non-empty slots and hide empty afternoon');
assert.deepEqual(mobileSlotSections, ['morning', 'evening', 'anytime'], 'mobile should order non-empty slots and hide empty afternoon');
assert.deepEqual(getDesktopRowIds(), [11, 12, 10, 13], 'desktop rows should be ordered by time slot');
assert.deepEqual(getMobileCardIds(), [11, 12, 10, 13], 'mobile cards should be ordered by time slot');

// Collapsed slot hides its rows/cards
renderMatrix(slotHabits, weekDays, todayKey, 'week', { collapsedSlots: { morning: true } });
assert.deepEqual(getDesktopRowIds(), [10, 13], 'collapsing morning should hide morning desktop rows');
assert.deepEqual(getMobileCardIds(), [10, 13], 'collapsing morning should hide morning mobile cards');

// 8. toggle-slot-collapse persists to localStorage & reorder sends POST /api/habits/reorder with rollback
localStorage.removeItem('orbit_collapsed_slots_v1');
mockHabits = slotHabits.map(h => ({ ...h, completed_dates: [...(h.completed_dates || [])] }));
const refreshBtn = new MockElement('button');
refreshBtn.dataset.action = 'filter-category';
refreshBtn.dataset.cat = 'All';
document.dispatchClick(refreshBtn);
await flushMicrotasks();

const collapseBtn = new MockElement('button');
collapseBtn.dataset.action = 'toggle-slot-collapse';
collapseBtn.dataset.slot = 'morning';
document.dispatchClick(collapseBtn);
await flushMicrotasks();
assert.equal(JSON.parse(localStorage.getItem('orbit_collapsed_slots_v1')).morning, true, 'collapsed slot should persist in localStorage');
assert.deepEqual(getDesktopRowIds(), [10, 13], 'morning rows should be hidden after click toggle');

// Uncollapse morning before reorder test
document.dispatchClick(collapseBtn);
await flushMicrotasks();
assert.deepEqual(getDesktopRowIds(), [11, 12, 10, 13], 'morning rows should reappear after uncollapsing');

let reorderPayload = null;
reorderHandler = async body => {
    reorderPayload = body;
    return { updated: body.habit_ids.length, order: [] };
};
const moveDownBtn = new MockElement('button');
moveDownBtn.dataset.action = 'move-habit-down';
moveDownBtn.dataset.habitId = '11';
moveDownBtn.dataset.slot = 'morning';
document.dispatchClick(moveDownBtn);
assert.deepEqual(getDesktopRowIds(), [12, 11, 10, 13], 'move-habit-down should swap optimistically within morning');
await flushMicrotasks();
assert.deepEqual(reorderPayload, { habit_ids: [12, 11, 10, 13] }, 'should POST full ordered habit_ids to /api/habits/reorder');

// Rejection rolls back optimistic reorder and shows toast
reorderHandler = async () => { throw new Error('Reorder failed'); };
const moveUpBtn = new MockElement('button');
moveUpBtn.dataset.action = 'move-habit-up';
moveUpBtn.dataset.habitId = '11';
moveUpBtn.dataset.slot = 'morning';
document.dispatchClick(moveUpBtn);
await flushMicrotasks();
assert.deepEqual(getDesktopRowIds(), [12, 11, 10, 13], 'should roll back order when /api/habits/reorder fails');
assert.equal(lastToastText(), 'Reorder failed', 'should display error toast on reorder failure');

// 9. Uniform cache-buster & ES module import-graph / export verification gate
const frontendDir = fileURLToPath(new URL('../frontend/', import.meta.url));
const frontendJsDir = join(frontendDir, 'js');
const canonicalVersionMatch = indexHtml.match(/href="styles\.css\?v=([^"&]+)"/);
assert.ok(canonicalVersionMatch, 'index.html must define canonical styles.css?v=<token>');
const canonicalVersion = canonicalVersionMatch[1];
assert.equal(canonicalVersion, 'i35', 'canonical cache-buster version must be i35');

const isExternalOrSkipped = ref => (
    /^(?:https?:)?\/\//i.test(ref) || ref.split('?')[0] === 'manifest.webmanifest'
);

const localHtmlRefs = [];
for (const m of indexHtml.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']stylesheet["']/i.test(tag)) continue;
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (hrefMatch && !isExternalOrSkipped(hrefMatch[1])) {
        localHtmlRefs.push({ kind: 'stylesheet', ref: hrefMatch[1] });
    }
}
for (const m of indexHtml.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    if (!isExternalOrSkipped(m[1])) {
        localHtmlRefs.push({ kind: 'script', ref: m[1] });
    }
}
assert.ok(localHtmlRefs.length >= 2, 'index.html should have local CSS and JS references to check');
for (const { kind, ref } of localHtmlRefs) {
    const [rawPath, query = ''] = ref.split('?');
    assert.equal(
        query,
        `v=${canonicalVersion}`,
        `index.html ${kind} "${ref}" must use exact cache-buster ?v=${canonicalVersion}`
    );
    const fullPath = resolve(frontendDir, rawPath);
    assert.equal(existsSync(fullPath), true, `index.html ${kind} "${ref}" does not exist on disk: ${fullPath}`);
}

function collectJsFiles(dir) {
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...collectJsFiles(full));
        else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
    }
    return out.sort();
}

function parseExports(source) {
    const exportsSet = new Set();
    const cleaned = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
    if (/\bexport\s+default\b/.test(cleaned)) {
        exportsSet.add('default');
    }
    for (const m of cleaned.matchAll(/\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g)) {
        exportsSet.add(m[1]);
    }
    for (const m of cleaned.matchAll(/\bexport\s+(?:const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) {
        exportsSet.add(m[1]);
    }
    for (const m of cleaned.matchAll(/\bexport\s*\{([\s\S]*?)\}/g)) {
        for (const part of m[1].split(',')) {
            const token = part.trim();
            if (!token) continue;
            const aliasMatch = token.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
            exportsSet.add(aliasMatch ? aliasMatch[2] : token);
        }
    }
    return exportsSet;
}

const jsFiles = collectJsFiles(frontendJsDir);
const exportCache = new Map();
const getExports = filePath => {
    if (!exportCache.has(filePath)) {
        exportCache.set(filePath, parseExports(readFileSync(filePath, 'utf8')));
    }
    return exportCache.get(filePath);
};

let esImportCount = 0;
for (const filePath of jsFiles) {
    const relFile = relative(frontendDir, filePath);
    const source = readFileSync(filePath, 'utf8');
    const cleaned = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
    const importRegex = /\bimport\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
    for (const m of cleaned.matchAll(importRegex)) {
        const clause = m[1].trim();
        const specifier = m[2].trim();
        if (!specifier.startsWith('./') && !specifier.startsWith('../')) continue;
        esImportCount += 1;

        const [rawPath, query = ''] = specifier.split('?');
        assert.equal(
            query,
            `v=${canonicalVersion}`,
            `${relFile}: import "${specifier}" must carry exact cache-buster ?v=${canonicalVersion}`
        );

        const targetPath = resolve(dirname(filePath), rawPath);
        assert.equal(
            existsSync(targetPath),
            true,
            `${relFile}: import "${specifier}" target does not exist on disk: ${targetPath}`
        );

        const targetExports = getExports(targetPath);
        const relTarget = relative(frontendDir, targetPath);

        const namedBlockMatch = clause.match(/\{([\s\S]*?)\}/);
        const withoutNamed = clause.replace(/\{[\s\S]*?\}/, '').trim();

        // Check default import binding if present (ignore namespace `* as ...`)
        const defaultPart = withoutNamed.replace(/,$/, '').trim();
        if (defaultPart && !defaultPart.startsWith('*')) {
            assert.equal(
                targetExports.has('default'),
                true,
                `${relFile}: default import "${defaultPart}" from "${specifier}" not exported by ${relTarget}`
            );
        }

        // Check every named binding (supports `foo as bar` aliases)
        if (namedBlockMatch) {
            for (const part of namedBlockMatch[1].split(',')) {
                const token = part.trim();
                if (!token) continue;
                const aliasMatch = token.match(/^([A-Za-z_$][\w$]*)\s+as\s+[A-Za-z_$][\w$]*$/);
                const importedName = aliasMatch ? aliasMatch[1] : token;
                assert.equal(
                    targetExports.has(importedName),
                    true,
                    `${relFile}: named import "${importedName}" from "${specifier}" not exported by ${relTarget}`
                );
            }
        }
    }
}

assert.equal(localHtmlRefs.length, 2, 'index.html should have exactly 2 local CSS/JS references');
assert.equal(jsFiles.length, 13, 'expected exactly 13 JS files under frontend/js/');
assert.equal(esImportCount, 23, 'expected exactly 23 local ES module imports under frontend/js/');
console.log(`CHECK 9 PASS (?v=${canonicalVersion}): ${localHtmlRefs.length} local HTML refs, ${esImportCount} local ES module imports across ${jsFiles.length} JS files verified.`);

// 10. I28.1 Decluttered check-in board, table-fixed alignment, and mobile full-width title checks
const matrixJs = readFileSync(new URL('../frontend/js/ui/matrix.js', import.meta.url), 'utf8');
assert.match(indexHtml, /<table[^>]*class="[^"]*\btable-fixed\b[^"]*\borbit-matrix-table\b/, 'desktop matrix <table> must include table-fixed');
assert.equal(matrixJs.includes('sm:max-w-none'), false, 'matrix.js must remove sm:max-w-none from sticky column');
assert.match(matrixJs, /\bw-32\b[^"]*min-w-\[8rem\]/, 'desktop actions column must be widened to w-32');

const bookHabit = {
    id: 99,
    name: 'Read',
    category: 'Mind',
    emoji: '📚',
    color: 'indigo',
    habit_type: 'book',
    time_slot: 'evening',
    target_per_week: 7,
    completed_dates: [todayKey],
    current_streak: 4,
    best_streak: 12,
    streak_unit: 'days',
    total_pages: 300,
    pages_read: 60,
    book_progress_pct: 20,
    book_range_label: 'p. 41–60',
    is_finished: false,
    sync_to_calendar: true,
    reminder_time: '21:00'
};
const scheduledHabit = {
    ...completedHabit,
    id: 100,
    name: 'Gym Session',
    category: 'Fitness',
    habit_type: 'scheduled',
    week_completed: 3,
    week_target: 4,
    streak_unit: 'weeks'
};

renderMatrix([completedHabit, bookHabit, scheduledHabit], weekDays, todayKey, 'week', { collapsedSlots: {} });

const desktopHtml = matrixBody.innerHTML;
const mobileHtml = mobileCards.innerHTML;

// Redundant clutter must be absent from both desktop rows and mobile cards
for (const html of [desktopHtml, mobileHtml]) {
    assert.equal(html.includes('Best:'), false, 'Best: streak text must be removed from board');
    assert.equal(html.includes('book-progress'), false, 'bookProgressText element must be removed from board');
    assert.equal(html.includes('milestone-progress'), false, 'milestoneProgressText element must be removed from board');
    assert.equal(html.includes('gcal-chip'), false, 'GCal reminder chip must be removed from board');
    assert.equal(html.includes('>Mind<'), false, 'category pill Mind must be removed from board');
    assert.equal(html.includes('>Health<'), false, 'category pill Health must be removed from board');
    assert.equal(html.includes('>Fitness<'), false, 'category pill Fitness must be removed from board');
    assert.equal(html.includes('21:00'), false, 'GCal reminder time must be removed from board');
    assert.equal(html.includes('p. 41–60'), true, 'bookRangeLabel (p. 41–60) must be preserved');
    assert.equal(html.includes('3/4 wk'), true, 'scheduled compact cue (3/4 wk) must be rendered');
    assert.equal(html.includes('data-action="move-habit-up"'), true, 'move-habit-up button must be preserved');
    assert.equal(html.includes('data-action="move-habit-down"'), true, 'move-habit-down button must be preserved');
    assert.equal(html.includes('data-action="edit-habit"'), true, 'edit-habit button must be preserved');
    assert.equal(html.includes('data-action="archive-habit"'), true, 'archive-habit button must be preserved');
    assert.equal(html.includes('data-action="toggle-date"'), true, 'toggle-date button must be preserved');
}

// Mobile card Line 1 must NOT contain the 4 action buttons squeezing the title
const bookCardMatch = mobileHtml.match(/data-mobile-habit-id="99"[\s\S]*?(?=data-mobile-habit-id=|$)/);
assert.ok(bookCardMatch, 'book mobile card should render');
const bookCardHtml = bookCardMatch[0];
const firstRowEnd = bookCardHtml.indexOf('data-mobile-streak-pill="99"');
assert.ok(firstRowEnd > 0, 'book mobile card Line 1 should contain streak pill');
const firstRowHtml = bookCardHtml.slice(0, firstRowEnd);
assert.match(firstRowHtml, /\bflex-1 min-w-0\b/, 'mobile card title must have flex-1 min-w-0 full width');
assert.equal(firstRowHtml.includes('move-habit-up'), false, 'move-habit-up must not squeeze mobile Line 1');
assert.equal(firstRowHtml.includes('edit-habit'), false, 'edit-habit must not squeeze mobile Line 1');
assert.equal(firstRowHtml.includes('archive-habit'), false, 'archive-habit must not squeeze mobile Line 1');

// Positive habit should have NO Line 2 badge cue on mobile
const posCardMatch = mobileHtml.match(/data-mobile-habit-id="1"[\s\S]*?(?=data-slot-section=|data-mobile-habit-id=|$)/);
assert.ok(posCardMatch, 'positive mobile card should render');
assert.equal(posCardMatch[0].includes('rounded-md'), false, 'positive habit mobile card should have no Line 2 badge cue');

// 11. M10.3 Rest Day shield UI, #habitActionModal reuse, and POST /api/habits/{id}/rest-day payloads
const apiJs = readFileSync(new URL('../frontend/js/api.js', import.meta.url), 'utf8');
for (const forbidden of ['reviewCard', 'fetchReview', 'renderReviewCard', 'set-review-period', 'yRating']) {
    assert.equal(indexHtml.includes(forbidden), false, `M10.2 token ${forbidden} must be absent from index.html`);
    assert.equal(mainJs.includes(forbidden), false, `M10.2 token ${forbidden} must be absent from main.js`);
    assert.equal(apiJs.includes(forbidden), false, `M10.2 token ${forbidden} must be absent from api.js`);
}
assert.match(stylesCss, /\.orbit-rest-cell\b/, 'styles.css must define .orbit-rest-cell');
assert.match(stylesCss, /\.orbit-rest-badge\b/, 'styles.css must define .orbit-rest-badge');
assert.match(stylesCss, /\.orbit-rest-toggle\b/, 'styles.css must define .orbit-rest-toggle');
assert.match(stylesCss, /\.orbit-rest-toggle\[data-rest-active="true"\]/, 'styles.css must style active .orbit-rest-toggle');

const counterHabit = {
    id: 201,
    name: 'Drink Water',
    category: 'Health',
    emoji: '💧',
    color: 'sky',
    habit_type: 'counter',
    time_slot: 'morning',
    target_per_week: 7,
    daily_target: 8,
    step_size: 1,
    unit_label: 'glasses',
    today_value: 3,
    daily_values: { [todayKey]: 3 },
    completed_dates: [],
    rest_dates: [],
    today_is_rest: false,
    current_streak: 2,
    best_streak: 6,
    streak_unit: 'days'
};
const restedPositiveHabit = {
    ...completedHabit,
    id: 202,
    name: 'Meditate',
    completed_dates: [],
    rest_dates: [todayKey],
    today_is_rest: true
};

// Rested day cell renders .orbit-rest-cell, data-rest="1", shield icon, and Rest title/badge
renderMatrix([restedPositiveHabit, counterHabit], weekDays, todayKey, 'week', { collapsedSlots: {} });
for (const html of [matrixBody.innerHTML, mobileCards.innerHTML]) {
    assert.equal(html.includes('data-action="open-action-sheet"'), true, 'shield trigger button must render on rows/cards');
    assert.equal(html.includes('orbit-rest-cell'), true, 'rested day cell must use .orbit-rest-cell');
    assert.equal(html.includes('data-rest="1"'), true, 'rested day cell must set data-rest="1"');
    assert.equal(html.includes('data-lucide="shield"'), true, 'rested day cell/badge must render shield icon');
    assert.equal(html.includes('orbit-rest-badge'), true, 'today-rested habit must render .orbit-rest-badge');
    assert.equal(html.includes('(Rest)'), true, 'rested day cell must expose Rest title/label');
}

// Single #habitActionModal supports toggle-rest-day for both positive and counter habits
assert.equal((indexHtml.match(/id="habitActionModal"/g) || []).length, 1, 'should reuse single #habitActionModal');
mockHabits = [{ ...restedPositiveHabit }, { ...counterHabit }];
const refreshAllBtn = new MockElement('button');
refreshAllBtn.dataset.action = 'filter-category';
refreshAllBtn.dataset.cat = 'All';
document.dispatchClick(refreshAllBtn);
await flushMicrotasks();

// Open action modal for positive habit (202) -> toggle-rest-day active=true
const openPosBtn = new MockElement('button');
openPosBtn.dataset.action = 'open-action-sheet';
openPosBtn.dataset.habitId = '202';
openPosBtn.dataset.date = todayKey;
document.dispatchClick(openPosBtn);
assert.equal(habitActionModal.classList.contains('hidden'), false, '#habitActionModal should open for positive habit');
assert.match(actionModalBody.innerHTML, /data-action="toggle-rest-day"/, 'positive habit modal must render toggle-rest-day');
assert.match(actionModalBody.innerHTML, /data-rest-active="true"/, 'rested positive habit should show active toggle');
assert.match(actionModalBody.innerHTML, /aria-pressed="true"/, 'rested positive habit should set aria-pressed="true"');

// Click toggle-rest-day to deactivate rest day on positive habit (202)
const restCalls = [];
restDayHandler = async (habitId, body) => {
    restCalls.push({ habitId, body });
    const target = mockHabits.find(h => h.id === habitId);
    if (target) {
        target.rest_dates = body.active ? [body.date] : [];
        target.today_is_rest = Boolean(body.active && body.date === todayKey);
    }
    return {
        habit_id: habitId,
        date: body.date,
        active: Boolean(body.active),
        rest_dates: body.active ? [body.date] : [],
        current_streak: 3,
        best_streak: 5,
        streak_unit: 'days',
        display_badge: body.active ? 'Rest' : null
    };
};
const toggleOffBtn = new MockElement('button');
toggleOffBtn.dataset.action = 'toggle-rest-day';
toggleOffBtn.dataset.habitId = '202';
toggleOffBtn.dataset.date = todayKey;
toggleOffBtn.dataset.restActive = 'true';
document.dispatchClick(toggleOffBtn);
await flushMicrotasks();
assert.equal(restCalls.length, 1);
assert.deepEqual(restCalls[0], { habitId: 202, body: { date: todayKey, active: false, today: todayKey } });
assert.match(actionModalBody.innerHTML, /data-rest-active="false"/, 'modal should re-render inactive state after toggle off');

// Open action modal for counter habit (201) -> toggle-rest-day active=false -> activate
const openCounterBtn = new MockElement('button');
openCounterBtn.dataset.action = 'open-action-sheet';
openCounterBtn.dataset.habitId = '201';
openCounterBtn.dataset.date = todayKey;
document.dispatchClick(openCounterBtn);
assert.match(actionModalBody.innerHTML, /data-action="toggle-rest-day"/, 'counter habit modal must render toggle-rest-day');
assert.match(actionModalBody.innerHTML, /action-counter-delta/, 'counter habit modal must keep counter controls');

const toggleOnBtn = new MockElement('button');
toggleOnBtn.dataset.action = 'toggle-rest-day';
toggleOnBtn.dataset.habitId = '201';
toggleOnBtn.dataset.date = todayKey;
toggleOnBtn.dataset.restActive = 'false';
document.dispatchClick(toggleOnBtn);
await flushMicrotasks();
assert.equal(restCalls.length, 2);
assert.deepEqual(restCalls[1], { habitId: 201, body: { date: todayKey, active: true, today: todayKey } });
assert.match(actionModalBody.innerHTML, /data-rest-active="true"/, 'counter modal should re-render active state after toggle on');

// 12. M11.1 (I31) Orbit Trophy Case modal, badges_modal.js exports, visual state & badge cards
const headerSectionMatch = indexHtml.match(/<header[\s\S]*?<\/header>/i);
assert.ok(headerSectionMatch, 'frontend/index.html must contain a <header> section');
assert.match(headerSectionMatch[0], /id="openBadgesBtn"[^>]*data-action="open-badges"/, '#openBadgesBtn with data-action="open-badges" must exist in header');

const badgesModalMatch = indexHtml.match(/<div[^>]*id="badgesModal"[\s\S]*?(?=<div[^>]*id="backupModal")/i);
assert.ok(badgesModalMatch, '#badgesModal must exist in frontend/index.html');
const badgesModalHtml = badgesModalMatch[0];
assert.match(badgesModalHtml, /data-action="close-badges"/, '#badgesModal must contain data-action="close-badges" close control');
assert.match(badgesModalHtml, /100dvh/, '#badgesModal must use 100dvh viewport cap');
assert.match(badgesModalHtml, /overflow-y-auto/, '#badgesModal must have scrollable overflow-y-auto body');

const badgesModal = ensureElement('badgesModal', 'div', 'hidden');
const badgesVisualState = ensureElement('badgesVisualState', 'div');
const badgesSummaryBar = ensureElement('badgesSummaryBar', 'div');
const badgesList = ensureElement('badgesList', 'div');

const badgesMod = await import('../frontend/js/ui/badges_modal.js?v=i35');
assert.equal(typeof badgesMod.renderBadgesModal, 'function', 'badges_modal.js must export renderBadgesModal');
assert.equal(typeof badgesMod.openBadgesModal, 'function', 'badges_modal.js must export openBadgesModal');
assert.equal(typeof badgesMod.closeBadgesModal, 'function', 'badges_modal.js must export closeBadgesModal');

const sampleBadgesPayload = {
    visual_state: {
        status: 'thriving',
        headline: 'Strong momentum today',
        completion_ratio_today: 0.75,
        missed_days: 0
    },
    summary: {
        earned_count: 3,
        total_habits: 4,
        active_count: 2,
        cracked_count: 1,
        lost_count: 1,
        highest_tier_label: 'Gold',
        highest_material: 'Brushed Gold'
    },
    badges: [
        {
            habit_id: 1,
            name: 'Morning Run',
            emoji: '🏃',
            theme: 'run',
            state: 'active',
            unit: 'days',
            current_value: 14,
            next_threshold: 21,
            next_tier_label: 'Silver',
            tier_label: 'Bronze',
            material: 'Copper',
            best_tier_label: 'Silver',
            progress_pct: 67,
            comeback_progress: 2,
            missed_days: 0,
            is_rest_today: true
        },
        {
            habit_id: 2,
            name: 'Strength Session',
            emoji: '🏋️',
            theme: 'orbit',
            state: 'cracked',
            unit: 'completions',
            current_value: 8,
            next_threshold: 10,
            next_tier_label: 'Bronze',
            tier_label: 'Iron',
            material: 'Slate',
            best_tier_label: 'Bronze',
            progress_pct: 80,
            comeback_progress: 1,
            missed_days: 2,
            is_rest_today: false
        }
    ]
};

badgesMod.renderBadgesModal(sampleBadgesPayload);
assert.match(badgesVisualState.innerHTML, /data-status="thriving"/, 'visual banner must render thriving status');
assert.match(badgesVisualState.innerHTML, /Strong momentum today/, 'visual banner must render headline');
assert.match(badgesVisualState.innerHTML, /75%/, 'visual banner must render today ratio percentage');
assert.match(badgesVisualState.innerHTML, /0d/, 'visual banner must render missed days');

assert.match(badgesSummaryBar.innerHTML, /3\/4/, 'summary bar must render earned_count/total_habits');
assert.match(badgesSummaryBar.innerHTML, />\s*2\s*</, 'summary bar must render active_count');
assert.match(badgesSummaryBar.innerHTML, />\s*1\s*</, 'summary bar must render cracked_count and lost_count');
assert.match(badgesSummaryBar.innerHTML, /Gold · Brushed Gold/, 'summary bar must render highest tier and material');

assert.match(badgesList.innerHTML, /Bronze \(Copper\)/, 'card must render tier and material');
assert.match(badgesList.innerHTML, /data-state="active">Active</, 'card must render active decay state pill');
assert.match(badgesList.innerHTML, /14 \/ 21d → Silver/, 'card must render days unit progress bar text');
assert.match(badgesList.innerHTML, /Best: Silver/, 'card must render Best: chip');
assert.match(badgesList.innerHTML, /Comeback 2\/3/, 'card must render Comeback X/3 chip');
assert.match(badgesList.innerHTML, /orbit-rest-badge">Rest</, 'card must render Rest chip');

// Cracked card renders on the At Risk / Lost tab
badgesMod.setBadgesTab('at_risk');
assert.match(badgesList.innerHTML, /data-state="cracked">Cracked</, 'card must render cracked decay state pill');
assert.match(badgesList.innerHTML, /8 \/ 10 completions → Bronze/, 'card must render completions unit progress bar text');
badgesMod.setBadgesTab('active');

// Verify cracking and shielded visual_state banners
badgesMod.renderBadgesModal({
    ...sampleBadgesPayload,
    visual_state: { status: 'cracking', headline: 'Missed a day recently', completion_ratio_today: 0.5, missed_days: 2 }
});
assert.match(badgesVisualState.innerHTML, /data-status="cracking"/, 'visual banner must render cracking status');
assert.match(badgesVisualState.innerHTML, /Missed a day recently/, 'cracking banner must render headline');
assert.match(badgesVisualState.innerHTML, /50%/, 'cracking banner must render ratio');
assert.match(badgesVisualState.innerHTML, /2d/, 'cracking banner must render missed_days');

badgesMod.renderBadgesModal({
    ...sampleBadgesPayload,
    visual_state: { status: 'shielded', headline: 'Protected by rest day', completion_ratio_today: 0, missed_days: 0 }
});
assert.match(badgesVisualState.innerHTML, /data-status="shielded"/, 'visual banner must render shielded status');
assert.match(badgesVisualState.innerHTML, /Protected by rest day/, 'shielded banner must render headline');

// openBadgesModal / closeBadgesModal visibility toggling
assert.equal(badgesModal.classList.contains('hidden'), true, '#badgesModal starts hidden');
badgesMod.openBadgesModal();
assert.equal(badgesModal.classList.contains('hidden'), false, 'openBadgesModal should remove hidden');
badgesMod.closeBadgesModal();
assert.equal(badgesModal.classList.contains('hidden'), true, 'closeBadgesModal should add hidden back');

// Zero Check-in board clutter introduced in matrix.js
assert.equal(/badges/i.test(matrixJs), false, 'matrix.js must not inject badges markup into the check-in board');

// 13. M12 (I34) Trophy Room & Persistent Medal Archive 3-tab modal
const badgesTabsMatch = badgesModalHtml.match(/<div[^>]*id="badgesTabs"[\s\S]*?<\/div>/i);
assert.ok(badgesTabsMatch, '#badgesTabs must exist inside #badgesModal');
const badgesTabsHtml = badgesTabsMatch[0];
const tabButtons = [...badgesTabsHtml.matchAll(/<button\b[^>]*>/gi)].map(m => m[0]);
assert.equal(tabButtons.length, 3, '#badgesTabs must contain exactly 3 tab buttons');
const expectedTabs = ['active', 'at_risk', 'trophy'];
for (const tab of expectedTabs) {
    const btnTag = tabButtons.find(tag => tag.includes(`data-tab="${tab}"`));
    assert.ok(btnTag, `#badgesTabs must contain button with data-tab="${tab}"`);
    assert.match(btnTag, /data-action="set-badges-tab"/, `tab "${tab}" must wire data-action="set-badges-tab"`);
    assert.match(btnTag, /min-h-\[44px\]/, `tab "${tab}" must use min-h-[44px] touch target`);
}

assert.equal(typeof badgesMod.setBadgesTab, 'function', 'badges_modal.js must export setBadgesTab');
assert.match(mainJs, /setBadgesTab/, 'main.js must import and wire setBadgesTab');
assert.match(mainJs, /action\s*===\s*'set-badges-tab'/, 'main.js must handle set-badges-tab click action');

// Register mock #badgesTabs with 3 buttons to verify active/aria-selected syncing
const badgesTabsEl = ensureElement('badgesTabs', 'div');
badgesTabsEl.children = [];
const mockTabButtons = {};
for (const tab of expectedTabs) {
    const btn = new MockElement('button');
    btn.dataset.action = 'set-badges-tab';
    btn.dataset.tab = tab;
    badgesTabsEl.appendChild(btn);
    mockTabButtons[tab] = btn;
}

const trophyPayload = {
    ...sampleBadgesPayload,
    badges: [
        ...sampleBadgesPayload.badges,
        {
            habit_id: 3,
            name: 'Cold Shower',
            emoji: '🥶',
            theme: 'hygiene',
            state: 'lost',
            unit: 'days',
            current_value: 1,
            next_threshold: 3,
            next_tier_label: 'Spark',
            tier_label: 'Unranked',
            material: 'Iron',
            best_tier_label: 'Bronze',
            progress_pct: 33,
            comeback_progress: 2,
            missed_days: 6,
            is_rest_today: false
        }
    ],
    trophy_room: [
        {
            id: 101,
            habit_id: 1,
            habit_name: 'Morning Run',
            habit_emoji: '🏃',
            material: 'Iron',
            tier_label: 'Spark',
            first_unlocked_at: '2026-10-01',
            times_earned: 2,
            is_archived_habit: false
        },
        {
            id: 102,
            habit_id: 9,
            habit_name: 'Old Stretch',
            habit_emoji: '🧘',
            material: 'Diamond',
            tier_label: 'Legend',
            first_unlocked_at: '2026-08-15',
            times_earned: 1,
            is_archived_habit: true
        },
        {
            id: 103,
            habit_id: 3,
            habit_name: 'Cold Shower',
            habit_emoji: '🥶',
            material: 'Comeback',
            tier_label: 'Comeback',
            first_unlocked_at: '2026-11-20',
            times_earned: 3,
            is_archived_habit: false
        },
        {
            id: 104,
            habit_id: 2,
            habit_name: 'Strength Session',
            habit_emoji: '🏋️',
            material: 'Gold',
            tier_label: 'Beacon',
            first_unlocked_at: '2026-09-10',
            times_earned: 1,
            is_archived_habit: false
        }
    ]
};

badgesMod.renderBadgesModal(trophyPayload, 'active');
assert.equal(mockTabButtons.active.getAttribute('aria-selected'), 'true', 'Active tab should be aria-selected');
assert.equal(mockTabButtons.active.classList.contains('is-active'), true, 'Active tab should have is-active');
assert.equal(mockTabButtons.trophy.getAttribute('aria-selected'), 'false', 'Trophy tab should not be aria-selected');
assert.equal(badgesList.innerHTML.includes('data-habit-id="1"'), true, 'Active tab must render active badge');
assert.equal(badgesList.innerHTML.includes('data-habit-id="2"'), false, 'Active tab must exclude cracked badge');
assert.equal(badgesList.innerHTML.includes('data-habit-id="3"'), false, 'Active tab must exclude lost badge');

// Active tab empty state when no badges are active
badgesMod.renderBadgesModal({
    ...trophyPayload,
    badges: trophyPayload.badges.filter(b => b.state !== 'active')
}, 'active');
assert.match(badgesList.innerHTML, /No active badges right now/, 'Active tab must render empty state when none active');

// Active tab empty state when there are zero habits
badgesMod.renderBadgesModal({ ...trophyPayload, badges: [] }, 'active');
assert.match(badgesList.innerHTML, /No active habits yet/, 'Active tab must render zero-habits empty state');

// At Risk / Lost tab shows cracked and lost badges with Comeback X/3
badgesMod.renderBadgesModal(trophyPayload, 'at_risk');
assert.equal(mockTabButtons.at_risk.getAttribute('aria-selected'), 'true', 'At Risk tab should be aria-selected');
assert.equal(badgesList.innerHTML.includes('data-habit-id="1"'), false, 'At Risk tab must exclude active badge');
assert.equal(badgesList.innerHTML.includes('data-habit-id="2"'), true, 'At Risk tab must render cracked badge');
assert.equal(badgesList.innerHTML.includes('data-habit-id="3"'), true, 'At Risk tab must render lost badge');
assert.match(badgesList.innerHTML, /Comeback 1\/3/, 'At Risk tab must show Comeback X/3 for cracked badge');
assert.match(badgesList.innerHTML, /Comeback 2\/3/, 'At Risk tab must show Comeback X/3 for lost badge');

// At Risk / Lost tab empty state
badgesMod.renderBadgesModal({
    ...trophyPayload,
    badges: trophyPayload.badges.filter(b => b.state === 'active')
}, 'at_risk');
assert.match(badgesList.innerHTML, /All habits are on track/, 'At Risk tab must show "All habits are on track" when empty');

// Click delegation through main.js switches to Trophy Room
const trophyTabClickBtn = new MockElement('button');
trophyTabClickBtn.dataset.action = 'set-badges-tab';
trophyTabClickBtn.dataset.tab = 'trophy';
badgesMod.renderBadgesModal(trophyPayload, 'active');
document.dispatchClick(trophyTabClickBtn);
assert.equal(mockTabButtons.trophy.getAttribute('aria-selected'), 'true', 'click delegation should select trophy tab');
const trophyGroups = [...badgesList.innerHTML.matchAll(/data-trophy-group="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(trophyGroups, ['Diamond', 'Gold', 'Iron', 'Comeback'], 'Trophy Room must order groups Diamond -> Iron (+ Comeback)');
assert.match(badgesList.innerHTML, /Earned 2026-08-15/, 'Trophy Room must display Earned YYYY-MM-DD');
assert.match(badgesList.innerHTML, /Earned 2026-10-01/, 'Trophy Room must display Earned date for Iron medal');
assert.match(badgesList.innerHTML, /×2/, 'Trophy Room must render ×N chip when times_earned > 1');
assert.match(badgesList.innerHTML, /×3/, 'Trophy Room must render ×3 chip for Comeback medal');
assert.equal(badgesList.innerHTML.includes('×1'), false, 'Trophy Room must omit ×1 chip when times_earned === 1');
assert.match(badgesList.innerHTML, /orbit-trophy-archived">Archived</, 'Trophy Room must render Archived tag for archived habits');

// Trophy Room empty state
badgesMod.renderBadgesModal({ ...trophyPayload, trophy_room: [] }, 'trophy');
assert.match(badgesList.innerHTML, /No medals unlocked yet/, 'Trophy Room must render empty state when trophy_room is empty');

// Restore default active tab
badgesMod.setBadgesTab('active');

// 14. M13 (I36) Global "Rest All Today" & In-App Backup/Restore
assert.match(headerSectionMatch[0], /id="openBackupBtn"[^>]*data-action="open-backup"/, '#openBackupBtn with data-action="open-backup" must exist in header');

const backupModalMatch = indexHtml.match(/<div[^>]*id="backupModal"[\s\S]*?<\/div>\s*<script/i);
assert.ok(backupModalMatch, '#backupModal must exist in frontend/index.html');
const backupModalHtml = backupModalMatch[0];
assert.match(backupModalHtml, /data-action="close-backup"/, '#backupModal must contain data-action="close-backup" close control');
assert.match(backupModalHtml, /100dvh/, '#backupModal must use 100dvh viewport cap');
assert.match(backupModalHtml, /overflow-y-auto/, '#backupModal must have scrollable overflow-y-auto body');
assert.match(backupModalHtml, /id="downloadBackupBtn"/, '#backupModal must contain #downloadBackupBtn');
assert.match(backupModalHtml, /id="restoreBackupFileInput"/, '#backupModal must contain #restoreBackupFileInput');
assert.match(backupModalHtml, /id="restoreConfirmPanel"/, '#backupModal must contain #restoreConfirmPanel');

// Zero clutter added to Weekly Check-in Board (matrix.js)
assert.equal(/rest-day-all/i.test(matrixJs), false, 'matrix.js must not inject rest-day-all clutter');
assert.equal(/backupModal|open-backup/i.test(matrixJs), false, 'matrix.js must not inject backup controls');

// Zero toISOString() used for backup filename in main.js
const handleDownloadMatch = mainJs.match(/async function handleDownloadBackup\(\)[\s\S]*?\n\}/);
assert.ok(handleDownloadMatch, 'main.js must define handleDownloadBackup');
assert.equal(/toISOString\s*\(/.test(handleDownloadMatch[0]), false, 'handleDownloadBackup must use local date key, never toISOString()');

// Rest All Today trigger inside #habitActionModal calling POST /api/logs/rest-day-all
mockHabits = [
    { ...restedPositiveHabit, id: 301, rest_dates: [], today_is_rest: false },
    { ...counterHabit, id: 302, rest_dates: [], today_is_rest: false }
];
const refreshForRestAllBtn = new MockElement('button');
refreshForRestAllBtn.dataset.action = 'filter-category';
refreshForRestAllBtn.dataset.cat = 'All';
document.dispatchClick(refreshForRestAllBtn);
await flushMicrotasks();

const openForRestAll = new MockElement('button');
openForRestAll.dataset.action = 'open-action-sheet';
openForRestAll.dataset.habitId = '301';
openForRestAll.dataset.date = todayKey;
document.dispatchClick(openForRestAll);
assert.match(actionModalBody.innerHTML, /data-action="toggle-rest-day-all"/, '#habitActionModal must render toggle-rest-day-all');
assert.match(actionModalBody.innerHTML, /Rest All Today/, '#habitActionModal should label Rest All Today when not all rested');

const restAllCalls = [];
restDayAllHandler = async body => {
    restAllCalls.push(body);
    let updated = 0;
    for (const h of mockHabits) {
        const has = (h.rest_dates || []).includes(body.date);
        if (has !== Boolean(body.active)) {
            h.rest_dates = body.active ? [body.date] : [];
            h.today_is_rest = Boolean(body.active && body.date === todayKey);
            updated += 1;
        }
    }
    return { date: body.date, active: Boolean(body.active), updated_count: updated };
};

const restAllBtn = new MockElement('button');
restAllBtn.dataset.action = 'toggle-rest-day-all';
restAllBtn.dataset.date = todayKey;
restAllBtn.dataset.restActive = 'false';
document.dispatchClick(restAllBtn);
await flushMicrotasks();
assert.equal(restAllCalls.length, 1);
assert.deepEqual(restAllCalls[0], { date: todayKey, active: true, today: todayKey });
assert.match(actionModalBody.innerHTML, /data-action="toggle-rest-day-all"[\s\S]*?data-rest-active="true"/, 'modal should re-render Rest All as active');
assert.match(actionModalBody.innerHTML, /All Resting Today \(Undo\)/, 'modal should show Undo label when all rested');

// Backup / Restore UI flow
const origCreateObjectURL = globalThis.URL.createObjectURL;
const origRevokeObjectURL = globalThis.URL.revokeObjectURL;
let revokedUrl = null;
globalThis.URL.createObjectURL = () => 'blob:mock-backup-url';
globalThis.URL.revokeObjectURL = url => { revokedUrl = url; };

let exportCalls = 0;
const sampleBackupData = {
    categories: [{ name: 'Health' }, { name: 'Focus' }],
    habits: [{ id: 1, name: 'Run' }],
    completions: [{ habit_id: 1, completed_date: todayKey }, { habit_id: 1, completed_date: '2026-11-27' }],
    medal_history: [{ habit_id: 1, tier_id: 'spark' }, { habit_id: 1, tier_id: 'seed' }, { habit_id: 1, tier_id: 'sprout' }]
};
exportHandler = async () => {
    exportCalls += 1;
    return sampleBackupData;
};

const importCalls = [];
importHandler = async payload => {
    importCalls.push(payload);
    return {
        categories_imported: payload.categories.length,
        habits_imported: payload.habits.length,
        completions_imported: payload.completions.length,
        medal_history_imported: (payload.medal_history || []).length
    };
};

// Open #backupModal via #openBackupBtn click
const openBackupTrigger = new MockElement('button');
openBackupTrigger.id = 'openBackupBtn';
openBackupTrigger.dataset.action = 'open-backup';
document.dispatchClick(openBackupTrigger);
assert.equal(backupModal.classList.contains('hidden'), false, '#openBackupBtn must open #backupModal');
assert.equal(restoreConfirmPanel.classList.contains('hidden'), true, '#restoreConfirmPanel starts hidden');

// Download Backup calls GET /api/export and triggers local date filename
mockCreatedLinks.length = 0;
const downloadBtn = new MockElement('button');
downloadBtn.dataset.action = 'download-backup';
document.dispatchClick(downloadBtn);
await flushMicrotasks();
assert.equal(exportCalls, 1, 'Download Backup must call GET /api/export');
assert.equal(mockCreatedLinks.length, 1, 'Download Backup should create anchor link');
assert.equal(mockCreatedLinks[0].download, `habit-orbit-backup-${todayKey}.json`, 'Backup filename must use local YYYY-MM-DD');
assert.equal(mockCreatedLinks[0]._clicked, true, 'Download anchor should be clicked');
assert.equal(revokedUrl, 'blob:mock-backup-url', 'Blob URL must be revoked after download');

// Select valid backup JSON -> populates #restoreConfirmPanel BEFORE calling POST /api/import
const mockFile = {
    async text() {
        return JSON.stringify(sampleBackupData);
    }
};
restoreBackupFileInput.files = [mockFile];
restoreBackupFileInput.dispatchEvent('change');
await flushMicrotasks();
assert.equal(importCalls.length, 0, 'Selecting file must NOT call POST /api/import before confirmation');
assert.equal(restoreConfirmPanel.classList.contains('hidden'), false, '#restoreConfirmPanel must appear after valid file selection');
assert.equal(restorePreviewCategories.textContent, '2');
assert.equal(restorePreviewHabits.textContent, '1');
assert.equal(restorePreviewCompletions.textContent, '2');
assert.equal(restorePreviewMedals.textContent, '3');

// Cancel aborts without importing
const cancelRestoreBtn = new MockElement('button');
cancelRestoreBtn.dataset.action = 'cancel-restore-backup';
document.dispatchClick(cancelRestoreBtn);
await flushMicrotasks();
assert.equal(importCalls.length, 0, 'Cancel must abort without calling POST /api/import');
assert.equal(restoreConfirmPanel.classList.contains('hidden'), true, 'Cancel must hide #restoreConfirmPanel');

// Re-select and Confirm calls POST /api/import and shows toast with counts
restoreBackupFileInput.files = [mockFile];
restoreBackupFileInput.dispatchEvent('change');
await flushMicrotasks();
const confirmActionBtn = new MockElement('button');
confirmActionBtn.dataset.action = 'confirm-restore-backup';
document.dispatchClick(confirmActionBtn);
await flushMicrotasks();
assert.equal(importCalls.length, 1, 'Confirm must call POST /api/import');
assert.equal(backupModal.classList.contains('hidden'), true, 'Confirm should close #backupModal');
assert.match(lastToastText(), /Restored 1 habits, 2 logs, 2 categories, 3 medals/, 'Toast must display imported counts');

globalThis.URL.createObjectURL = origCreateObjectURL;
globalThis.URL.revokeObjectURL = origRevokeObjectURL;

// 15. M14 (I37) PWA dark launch polish, offline banner, Morning Yesterday Grace strip, and deep links
// 15a. PWA dark launch meta & manifest checks
assert.match(indexHtml, /<meta\s+name="theme-color"\s+content="#0f172a"\s*\/?>/i, 'index.html theme-color must be #0f172a');
assert.match(indexHtml, /<meta\s+name="apple-mobile-web-app-status-bar-style"\s+content="black-translucent"\s*\/?>/i, 'index.html must set apple-mobile-web-app-status-bar-style to black-translucent');
const manifestJson = JSON.parse(readFileSync(new URL('../frontend/manifest.webmanifest', import.meta.url), 'utf8'));
assert.equal(manifestJson.theme_color, '#0f172a', 'manifest.webmanifest theme_color must be #0f172a');
assert.equal(manifestJson.background_color, '#0f172a', 'manifest.webmanifest background_color must be #0f172a');

// Zero clutter in matrix.js
for (const token of ['yesterdayGraceStrip', 'offlineBanner', 'orbit-deep-link-highlight']) {
    assert.equal(matrixJs.includes(token), false, `${token} must be absent from frontend/js/ui/matrix.js`);
}

// 15b. #offlineBanner static markup + live network rejection/recovery flow
const offlineBannerMatch = indexHtml.match(/<div[^>]*id="offlineBanner"[\s\S]*?<\/div>\s*<\/div>/i);
assert.ok(offlineBannerMatch, '#offlineBanner must exist in frontend/index.html');
assert.match(offlineBannerMatch[0], /\bhidden\b/, '#offlineBanner must start hidden');
assert.match(offlineBannerMatch[0], /id="offlineRetryBtn"[\s\S]*?data-action="retry-offline"/, '#offlineRetryBtn must wire data-action="retry-offline"');
assert.match(offlineBannerMatch[0], /min-h-\[44px\]/, '#offlineRetryBtn must use min-h-[44px] touch target');

const offlineBannerEl = ensureElement('offlineBanner', 'div', 'hidden');
const origFetch = globalThis.fetch;
let retryCount = 0;
globalThis.fetch = async () => {
    retryCount += 1;
    throw new TypeError('Failed to fetch');
};
const offlineRetryTrigger = new MockElement('button');
offlineRetryTrigger.id = 'offlineRetryBtn';
offlineRetryTrigger.dataset.action = 'retry-offline';
document.dispatchClick(offlineRetryTrigger);
await flushMicrotasks();
assert.equal(offlineBannerEl.classList.contains('hidden'), false, '#offlineBanner must appear on network fetch rejection');
assert.ok(retryCount >= 1, 'Clicking Retry must trigger a retry fetch');

// Restore fetch so subsequent response auto-hides #offlineBanner
globalThis.fetch = origFetch;
document.dispatchClick(offlineRetryTrigger);
await flushMicrotasks();
assert.equal(offlineBannerEl.classList.contains('hidden'), true, '#offlineBanner must auto-hide once a fetch receives a response');

// HTTP 502 / 503 / 504 gateway responses must show #offlineBanner and keep it shown until a non-gateway response
for (const statusCode of [502, 503, 504]) {
    globalThis.fetch = async () => ({
        ok: false,
        status: statusCode,
        async json() { return { detail: `Gateway ${statusCode}` }; },
        async text() { return JSON.stringify({ detail: `Gateway ${statusCode}` }); }
    });
    document.dispatchClick(offlineRetryTrigger);
    await flushMicrotasks();
    assert.equal(
        offlineBannerEl.classList.contains('hidden'),
        false,
        `#offlineBanner must show and remain visible on HTTP ${statusCode}`
    );

    globalThis.fetch = origFetch;
    document.dispatchClick(offlineRetryTrigger);
    await flushMicrotasks();
    assert.equal(
        offlineBannerEl.classList.contains('hidden'),
        true,
        `#offlineBanner must auto-hide on HTTP 200 after HTTP ${statusCode}`
    );
}

// 15c. Morning Yesterday Grace strip
const graceStripEl = ensureElement('yesterdayGraceStrip', 'section', 'hidden');
const graceLabelEl = ensureElement('yesterdayGraceLabel', 'span');
const gracePillsEl = ensureElement('yesterdayGracePills', 'div');
const yesterdayKey = toDateKey(addDays(getTodayNoon(), -1));

const cleanStreakHabit = {
    id: 401,
    name: 'No Soda',
    emoji: '🚫',
    color: 'rose',
    habit_type: 'clean_streak',
    time_slot: 'anytime',
    completed_dates: [],
    rest_dates: [],
    current_streak: 5,
    best_streak: 10,
    streak_unit: 'days'
};
const gracePendingHabit = {
    id: 402,
    name: 'Evening Walk',
    emoji: '🚶',
    color: 'emerald',
    habit_type: 'positive',
    time_slot: 'evening',
    completed_dates: [],
    rest_dates: [],
    current_streak: 2,
    best_streak: 8,
    streak_unit: 'days'
};
const graceRestedHabit = {
    id: 403,
    name: 'Meditation',
    emoji: '🧘',
    color: 'indigo',
    habit_type: 'positive',
    time_slot: 'morning',
    completed_dates: [],
    rest_dates: [yesterdayKey],
    current_streak: 4,
    best_streak: 4,
    streak_unit: 'days'
};
const graceScheduledHabit = {
    id: 404,
    name: 'Gym Workout',
    emoji: '🏋️',
    color: 'amber',
    habit_type: 'scheduled',
    target_per_week: 3,
    time_slot: 'afternoon',
    completed_dates: [],
    rest_dates: [],
    current_streak: 2,
    best_streak: 5,
    streak_unit: 'weeks'
};

const triggerRefresh = async () => {
    const btn = new MockElement('button');
    btn.dataset.action = 'filter-category';
    btn.dataset.cat = 'All';
    document.dispatchClick(btn);
    await flushMicrotasks();
};

const origGetHours = Date.prototype.getHours;
try {
    localStorage.removeItem('orbit_grace_dismissed_v1');
    mockHabits = [cleanStreakHabit, gracePendingHabit, graceRestedHabit, graceScheduledHabit];

    // Local hour >= 12 -> hidden
    Date.prototype.getHours = () => 14;
    await triggerRefresh();
    assert.equal(graceStripEl.classList.contains('hidden'), true, '#yesterdayGraceStrip must stay hidden when local hour >= 12');

    // Local hour < 12 with 1 incomplete non-rest non-clean_streak non-scheduled habit -> visible
    Date.prototype.getHours = () => 9;
    await triggerRefresh();
    assert.equal(graceStripEl.classList.contains('hidden'), false, '#yesterdayGraceStrip must show when local hour < 12 and pending habits exist');
    assert.equal(graceLabelEl.textContent, 'Yesterday: 1 habit left', 'grace label must count pending non-clean_streak non-rest non-scheduled habits');
    assert.match(gracePillsEl.innerHTML, /data-action="grace-log-yesterday"/, 'simple habit pill must wire grace-log-yesterday');
    assert.match(gracePillsEl.innerHTML, new RegExp(`data-date="${yesterdayKey}"`), 'grace pill must anchor to yesterdayKey');
    assert.equal(gracePillsEl.innerHTML.includes('No Soda'), false, 'clean_streak habit must be excluded from Yesterday Grace strip');
    assert.equal(gracePillsEl.innerHTML.includes('Meditation'), false, 'rested habit must be excluded from Yesterday Grace strip');
    assert.equal(gracePillsEl.innerHTML.includes('Gym Workout'), false, 'scheduled habit must be excluded from Yesterday Grace strip');

    // Stale dismissal from yesterdayKey must NOT suppress the strip today
    localStorage.setItem('orbit_grace_dismissed_v1', yesterdayKey);
    await triggerRefresh();
    assert.equal(graceStripEl.classList.contains('hidden'), false, 'orbit_grace_dismissed_v1 set to yesterdayKey must not suppress strip today');
    localStorage.removeItem('orbit_grace_dismissed_v1');

    // One-tap pill calls POST /api/logs with yesterdayKey
    const graceLogCalls = [];
    const origToggleHandler = toggleHandler;
    toggleHandler = async body => {
        graceLogCalls.push(body);
        gracePendingHabit.completed_dates = [body.completed_date];
        return { completed: true };
    };
    const gracePillBtn = new MockElement('button');
    gracePillBtn.dataset.action = 'grace-log-yesterday';
    gracePillBtn.dataset.habitId = '402';
    gracePillBtn.dataset.date = yesterdayKey;
    document.dispatchClick(gracePillBtn);
    await flushMicrotasks();
    toggleHandler = origToggleHandler;
    assert.equal(graceLogCalls.length, 1, 'grace-log-yesterday must call POST /api/logs');
    assert.equal(graceLogCalls[0].habit_id, 402);
    assert.equal(graceLogCalls[0].completed_date, yesterdayKey);
    assert.equal(graceStripEl.classList.contains('hidden'), true, '#yesterdayGraceStrip must hide once zero pending habits remain');

    // Dismiss persists todayKey to localStorage
    gracePendingHabit.completed_dates = [];
    await triggerRefresh();
    assert.equal(graceStripEl.classList.contains('hidden'), false, '#yesterdayGraceStrip should reappear when habit is incomplete again');
    const dismissGraceBtn = new MockElement('button');
    dismissGraceBtn.dataset.action = 'dismiss-yesterday-grace';
    document.dispatchClick(dismissGraceBtn);
    await flushMicrotasks();
    assert.equal(localStorage.getItem('orbit_grace_dismissed_v1'), todayKey, 'Dismiss must persist todayKey to localStorage');
    assert.equal(graceStripEl.classList.contains('hidden'), true, 'Dismiss must hide #yesterdayGraceStrip');
    await triggerRefresh();
    assert.equal(graceStripEl.classList.contains('hidden'), true, '#yesterdayGraceStrip must remain hidden for today after dismiss');
} finally {
    Date.prototype.getHours = origGetHours;
    localStorage.removeItem('orbit_grace_dismissed_v1');
}

// 15d. Startup deep-link handling (?habit=<id>, ?open=badges, missing ID soft fail)
const origQuerySelector = globalThis.document.querySelector;
const origLocation = globalThis.window.location;
const origHistory = globalThis.window.history;
const origDocListeners = new Map([...docListeners.entries()].map(([k, v]) => [k, [...v]]));
const origWinListeners = new Map([...winListeners.entries()].map(([k, v]) => [k, [...v]]));

try {
    const runFreshStartup = async ({ tag, search, queryMap = {} }) => {
        docListeners.clear();
        winListeners.clear();
        const replacedUrls = [];
        globalThis.window.location = { pathname: '/', search, hash: '' };
        globalThis.window.history = {
            replaceState(_state, _title, url) {
                replacedUrls.push(String(url));
            }
        };
        globalThis.document.querySelector = selector => queryMap[selector] ?? null;

        await import(`../frontend/js/main.js?v=i35&dl=${tag}`);
        for (const fn of winListeners.get('DOMContentLoaded') || []) {
            await fn();
        }
        await flushMicrotasks();
        return { replacedUrls };
    };

    mockHabits = [completedHabit, incompleteHabit];

    // ?habit=1 scrolls, highlights, and strips query param
    let scrolledOpts = null;
    const mockHabitRow = new MockElement('tr');
    mockHabitRow.dataset.habitId = '1';
    mockHabitRow.offsetParent = {};
    mockHabitRow.scrollIntoView = opts => { scrolledOpts = opts; };
    const habitDl = await runFreshStartup({
        tag: 'habit',
        search: '?habit=1',
        queryMap: { 'tr[data-habit-id="1"]': mockHabitRow }
    });
    assert.ok(scrolledOpts, '?habit=1 must call scrollIntoView on the active habit row');
    assert.equal(mockHabitRow.classList.contains('orbit-deep-link-highlight'), true, '?habit=1 must add .orbit-deep-link-highlight');
    assert.deepEqual(habitDl.replacedUrls, ['/'], '?habit=1 must strip habit param via history.replaceState');

    // ?open=badges opens #badgesModal and strips query param
    badgesModal.classList.add('hidden');
    const origBadgesFetch = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
        if (String(url).startsWith('/api/badges')) {
            return {
                ok: true,
                status: 200,
                async json() { return trophyPayload; }
            };
        }
        return origBadgesFetch(url, options);
    };
    const badgesDl = await runFreshStartup({
        tag: 'badges',
        search: '?open=badges'
    });
    globalThis.fetch = origBadgesFetch;
    assert.equal(badgesModal.classList.contains('hidden'), false, '?open=badges must open #badgesModal');
    assert.deepEqual(badgesDl.replacedUrls, ['/'], '?open=badges must strip open param via history.replaceState');
    badgesModal.classList.add('hidden');

    // Missing/archived habit ID fails softly without throwing and still strips param
    const missingDl = await runFreshStartup({
        tag: 'missing',
        search: '?habit=999999'
    });
    assert.deepEqual(missingDl.replacedUrls, ['/'], '?habit=999999 must still strip habit param and fail softly');
} finally {
    globalThis.document.querySelector = origQuerySelector;
    globalThis.window.location = origLocation;
    globalThis.window.history = origHistory;
    docListeners.clear();
    for (const [k, v] of origDocListeners.entries()) docListeners.set(k, v);
    winListeners.clear();
    for (const [k, v] of origWinListeners.entries()) winListeners.set(k, v);
}

globalThis.setInterval = origSetInterval;
globalThis.setTimeout = origSetTimeout;
console.log('PASS: all 15 frontend interaction & static checks succeeded.');
