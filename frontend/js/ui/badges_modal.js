import { escapeHtml } from './toast.js?v=i34';

const VISUAL_STATUS_META = {
    thriving: { label: 'Thriving', icon: 'sparkles' },
    at_risk: { label: 'At Risk', icon: 'clock' },
    cracking: { label: 'Cracking', icon: 'alert-triangle' },
    broken: { label: 'Broken', icon: 'shield-alert' },
    shielded: { label: 'Shielded', icon: 'shield' }
};

const BADGE_STATE_LABEL = {
    active: 'Active',
    cracked: 'Cracked',
    lost: 'Lost'
};

const THEME_META = {
    read: { label: 'Read', icon: 'book-open' },
    run: { label: 'Run', icon: 'activity' },
    sleep: { label: 'Sleep', icon: 'moon' },
    hygiene: { label: 'Hygiene', icon: 'droplets' },
    orbit: { label: 'Orbit', icon: 'orbit' }
};

const BADGES_TABS = ['active', 'at_risk', 'trophy'];

const TROPHY_GROUP_ORDER = [
    'Diamond',
    'Obsidian',
    'Platinum',
    'Gold',
    'Silver',
    'Copper',
    'Bronze',
    'Iron',
    'Comeback'
];

let activeBadgesTab = 'active';
let lastBadgesData = null;

function formatProgressText(badge) {
    const unitSuffix = badge.unit === 'completions' ? ' completions' : 'd';
    const current = Number(badge.current_value) || 0;
    if (badge.next_threshold && badge.next_tier_label) {
        return `${current} / ${badge.next_threshold}${unitSuffix} → ${escapeHtml(badge.next_tier_label)}`;
    }
    return `${current}${unitSuffix} · Max tier reached`;
}

function renderVisualStateBanner(visualState) {
    const status = visualState?.status && VISUAL_STATUS_META[visualState.status]
        ? visualState.status
        : 'thriving';
    const meta = VISUAL_STATUS_META[status];
    const headline = escapeHtml(visualState?.headline || 'All systems in orbit');
    const ratioPct = Math.round(Math.max(0, Math.min(1, Number(visualState?.completion_ratio_today ?? 0))) * 100);
    const missedDays = Math.max(0, Number(visualState?.missed_days ?? 0));

    return `
        <div class="orbit-visual-banner" data-status="${status}">
            <div class="flex items-center gap-3 min-w-0">
                <span class="orbit-badge-state" data-status="${status}">
                    <i data-lucide="${meta.icon}" class="w-3.5 h-3.5"></i>
                    <span>${meta.label}</span>
                </span>
                <p class="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">${headline}</p>
            </div>
            <div class="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                <span>Today: <strong class="text-slate-800 dark:text-slate-100">${ratioPct}%</strong></span>
                <span>Missed: <strong class="text-slate-800 dark:text-slate-100">${missedDays}d</strong></span>
            </div>
        </div>
    `;
}

function renderSummaryStrip(summary) {
    const earned = Number(summary?.earned_count ?? 0);
    const total = Number(summary?.total_habits ?? 0);
    const cracked = Number(summary?.cracked_count ?? 0);
    const lost = Number(summary?.lost_count ?? 0);
    const active = Number(summary?.active_count ?? 0);
    const highestText = summary?.highest_tier_label
        ? `${escapeHtml(summary.highest_tier_label)}${summary.highest_material ? ` · ${escapeHtml(summary.highest_material)}` : ''}`
        : 'None yet';

    return `
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div class="orbit-badge-summary-tile">
                <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Earned</div>
                <div class="text-lg font-extrabold tabular-nums text-emerald-500">${earned}/${total}</div>
            </div>
            <div class="orbit-badge-summary-tile">
                <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Active</div>
                <div class="text-lg font-extrabold tabular-nums text-slate-800 dark:text-slate-100">${active}</div>
            </div>
            <div class="orbit-badge-summary-tile">
                <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Cracked</div>
                <div class="text-lg font-extrabold tabular-nums text-orange-500">${cracked}</div>
            </div>
            <div class="orbit-badge-summary-tile">
                <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Lost</div>
                <div class="text-lg font-extrabold tabular-nums text-rose-500">${lost}</div>
            </div>
            <div class="orbit-badge-summary-tile col-span-2 sm:col-span-1">
                <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Highest</div>
                <div class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate mt-1">${highestText}</div>
            </div>
        </div>
    `;
}

function renderBadgeCard(badge) {
    const theme = THEME_META[badge.theme] ? badge.theme : 'orbit';
    const themeMeta = THEME_META[theme];
    const state = BADGE_STATE_LABEL[badge.state] ? badge.state : 'active';
    const stateLabel = BADGE_STATE_LABEL[state];
    const safeName = escapeHtml(badge.name || 'Habit');
    const safeEmoji = escapeHtml(badge.emoji || '🎯');
    const tierText = badge.tier_label
        ? `${escapeHtml(badge.tier_label)}${badge.material ? ` (${escapeHtml(badge.material)})` : ''}`
        : 'Unranked';
    const progressPct = Math.max(0, Math.min(100, Number(badge.progress_pct ?? 0)));
    const comeback = Math.max(0, Math.min(3, Number(badge.comeback_progress ?? 0)));
    const missedDays = Math.max(0, Number(badge.missed_days ?? 0));

    const bestChipHtml = badge.best_tier_label
        ? `<span class="orbit-badge-chip">Best: ${escapeHtml(badge.best_tier_label)}</span>`
        : '';
    const comebackChipHtml = comeback > 0
        ? `<span class="orbit-badge-chip">Comeback ${comeback}/3</span>`
        : '';
    const restChipHtml = badge.is_rest_today
        ? '<span class="orbit-rest-badge">Rest</span>'
        : '';
    const missedHintHtml = missedDays > 0
        ? `<span class="text-[11px] font-medium text-slate-400">${missedDays}d missed</span>`
        : '';

    return `
        <article class="orbit-badge-card" data-habit-id="${badge.habit_id}" data-state="${state}" data-theme="${theme}">
            <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                    <span class="orbit-badge-theme" title="${themeMeta.label}">
                        <i data-lucide="${themeMeta.icon}" class="w-4 h-4"></i>
                    </span>
                    <div class="min-w-0">
                        <div class="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">${safeEmoji} ${safeName}</div>
                        <div class="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">${tierText}</div>
                    </div>
                </div>
                <span class="orbit-badge-state shrink-0" data-state="${state}">${stateLabel}</span>
            </div>

            <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    <span class="truncate">${formatProgressText(badge)}</span>
                    <span class="shrink-0 font-bold text-slate-700 dark:text-slate-200">${progressPct}%</span>
                </div>
                <div class="orbit-badge-progress" role="progressbar" aria-valuenow="${progressPct}" aria-valuemin="0" aria-valuemax="100">
                    <div class="orbit-badge-progress-fill" data-state="${state}" style="width: ${progressPct}%"></div>
                </div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
                ${bestChipHtml}
                ${comebackChipHtml}
                ${restChipHtml}
                ${missedHintHtml}
            </div>
        </article>
    `;
}

function renderTrophyCard(item) {
    const safeName = escapeHtml(item?.habit_name || 'Habit');
    const safeEmoji = escapeHtml(item?.habit_emoji || '🎯');
    const material = String(item?.material || 'Iron');
    const safeMaterial = escapeHtml(material);
    const tierLabel = escapeHtml(item?.tier_label || material);
    const pillLabel = material === 'Comeback' ? 'Comeback' : `${safeMaterial} · ${tierLabel}`;
    const unlockedAt = escapeHtml(item?.first_unlocked_at || '');
    const timesEarned = Math.max(1, Number(item?.times_earned ?? 1));
    const isArchived = Boolean(item?.is_archived_habit);

    const timesChipHtml = timesEarned > 1
        ? `<span class="orbit-trophy-count tabular-nums">×${timesEarned}</span>`
        : '';
    const archivedTagHtml = isArchived
        ? '<span class="orbit-trophy-archived">Archived</span>'
        : '';

    return `
        <article class="orbit-trophy-card" data-trophy-id="${escapeHtml(String(item?.id ?? ''))}" data-material="${safeMaterial}" data-archived="${isArchived ? 'true' : 'false'}">
            <div class="flex items-start justify-between gap-2">
                <div class="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">${safeEmoji} ${safeName}</div>
                <span class="orbit-material-pill shrink-0" data-material="${safeMaterial}">${pillLabel}</span>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span class="tabular-nums font-medium">Earned ${unlockedAt}</span>
                <div class="flex items-center gap-1.5">
                    ${timesChipHtml}
                    ${archivedTagHtml}
                </div>
            </div>
        </article>
    `;
}

function renderTrophyRoom(trophyItems) {
    if (trophyItems.length === 0) {
        return '<div class="sm:col-span-2 py-8 text-center text-xs text-slate-400">No medals unlocked yet. Reach a 3-day streak to earn your first Spark (Iron) medal.</div>';
    }

    const groups = new Map();
    for (const item of trophyItems) {
        const key = String(item?.material || 'Iron');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
    }

    const orderedKeys = [
        ...TROPHY_GROUP_ORDER.filter(k => groups.has(k)),
        ...Array.from(groups.keys()).filter(k => !TROPHY_GROUP_ORDER.includes(k))
    ];

    return orderedKeys.map(material => {
        const items = groups.get(material);
        const safeMaterial = escapeHtml(material);
        return `
            <section class="sm:col-span-2 orbit-trophy-group" data-trophy-group="${safeMaterial}">
                <div class="orbit-trophy-group-header">
                    <span class="orbit-material-pill" data-material="${safeMaterial}">${safeMaterial}</span>
                    <span class="text-[11px] font-semibold text-slate-400 tabular-nums">${items.length}</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    ${items.map(renderTrophyCard).join('')}
                </div>
            </section>
        `;
    }).join('');
}

function syncBadgesTabButtons() {
    const tabsEl = document.getElementById('badgesTabs');
    if (!tabsEl) return;
    tabsEl.querySelectorAll('[data-action="set-badges-tab"]').forEach(btn => {
        const isActive = btn.dataset.tab === activeBadgesTab;
        btn.dataset.active = isActive ? 'true' : 'false';
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        btn.classList.toggle('is-active', isActive);
    });
}

function renderBadgesListForTab(data) {
    const listEl = document.getElementById('badgesList');
    if (!listEl) return;

    const badges = Array.isArray(data?.badges) ? data.badges : [];
    const trophyRoom = Array.isArray(data?.trophy_room) ? data.trophy_room : [];

    if (activeBadgesTab === 'trophy') {
        listEl.innerHTML = renderTrophyRoom(trophyRoom);
    } else if (activeBadgesTab === 'at_risk') {
        const atRisk = badges.filter(b => b.state === 'cracked' || b.state === 'lost');
        listEl.innerHTML = atRisk.length === 0
            ? '<div class="sm:col-span-2 py-8 text-center text-xs text-slate-400">All habits are on track</div>'
            : atRisk.map(renderBadgeCard).join('');
    } else {
        const active = badges.filter(b => b.state === 'active');
        if (badges.length === 0) {
            listEl.innerHTML = '<div class="sm:col-span-2 py-8 text-center text-xs text-slate-400">No active habits yet. Add a habit to start earning automaticity badges.</div>';
        } else if (active.length === 0) {
            listEl.innerHTML = '<div class="sm:col-span-2 py-8 text-center text-xs text-slate-400">No active badges right now. Check At Risk / Lost to reclaim your momentum.</div>';
        } else {
            listEl.innerHTML = active.map(renderBadgeCard).join('');
        }
    }

    if (typeof window.lucide !== 'undefined') {
        window.lucide.createIcons();
    }
}

export function setBadgesTab(tab) {
    const nextTab = BADGES_TABS.includes(tab) ? tab : 'active';
    activeBadgesTab = nextTab;
    syncBadgesTabButtons();
    if (lastBadgesData) {
        renderBadgesListForTab(lastBadgesData);
    }
}

export function renderBadgesModal(data, tab = null) {
    const visualEl = document.getElementById('badgesVisualState');
    const summaryEl = document.getElementById('badgesSummaryBar');
    const listEl = document.getElementById('badgesList');
    if (!visualEl || !summaryEl || !listEl) return;

    lastBadgesData = data || {};
    if (tab && BADGES_TABS.includes(tab)) {
        activeBadgesTab = tab;
    }

    visualEl.innerHTML = renderVisualStateBanner(lastBadgesData.visual_state);
    summaryEl.innerHTML = renderSummaryStrip(lastBadgesData.summary);
    syncBadgesTabButtons();
    renderBadgesListForTab(lastBadgesData);
}

export function openBadgesModal() {
    const modal = document.getElementById('badgesModal');
    if (!modal) return;
    syncBadgesTabButtons();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.body.classList.add('overflow-hidden');
}

export function closeBadgesModal() {
    const modal = document.getElementById('badgesModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    const anyOtherOpen = ['habitModal', 'archivedModal', 'categoryModal', 'habitActionModal'].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
    });
    if (!anyOtherOpen) {
        document.body.classList.remove('overflow-hidden');
    }
}
