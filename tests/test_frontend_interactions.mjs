import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
    createElement(tag) { return new MockElement(tag); },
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

globalThis.fetch = async (url, options = {}) => {
    const path = String(url);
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

const { renderMatrix } = await import('../frontend/js/ui/matrix.js?v=i27');
const { toDateKey, getTodayNoon } = await import('../frontend/js/dates.js');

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
await import('../frontend/js/main.js?v=i27');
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

const { setNotifyBeforeValue, getGCalFormPayload } = await import('../frontend/js/ui/modal.js?v=i27');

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

globalThis.setInterval = origSetInterval;
globalThis.setTimeout = origSetTimeout;
console.log('PASS: all 5 frontend interaction & static checks succeeded.');
