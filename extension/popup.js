function formatDuration(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins === 0) return `${secs}s`;
    return `${mins}m`;
}

function escapeText(str) {
    return String(str).replace(/[&<>"']/g, ch => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[ch]));
}

async function renderPopup() {
    const {
        trackedHabits = [],
        pendingDeltas = {},
        lastSyncAt = null,
        lastError = null
    } = await chrome.storage.local.get([
        'trackedHabits',
        'pendingDeltas',
        'lastSyncAt',
        'lastError'
    ]);

    const errEl = document.getElementById('errorBanner');
    if (lastError) {
        errEl.hidden = false;
        errEl.textContent = lastError;
    } else {
        errEl.hidden = true;
    }

    const listEl = document.getElementById('habitList');
    if (trackedHabits.length === 0) {
        listEl.innerHTML = '<div class="empty">No active time-limit habits configured in Orbit.</div>';
    } else {
        listEl.innerHTML = trackedHabits.map(habit => {
            const used = habit.today_usage_seconds || 0;
            const maxSecs = (habit.max_minutes_per_day || 30) * 60;
            const pct = Math.min(100, Math.round((used / maxSecs) * 100));
            const color = used > maxSecs ? '#f43f5e' : pct >= 80 ? '#f59e0b' : '#10b981';
            const domains = (habit.tracked_domains || []).map(escapeText).join(', ');

            return `
                <div class="card">
                    <div class="row">
                        <strong>${escapeText(habit.emoji)} ${escapeText(habit.name)}</strong>
                        <span>${formatDuration(used)} / ${habit.max_minutes_per_day}m</span>
                    </div>
                    <div class="domains">${domains}</div>
                    <div class="bar-bg">
                        <div class="bar-fill" style="width: ${pct}%; background: ${color};"></div>
                    </div>
                </div>
            `;
        }).join('');
    }

    const pendingTotal = Object.values(pendingDeltas).reduce((a, b) => a + b, 0);
    const statusEl = document.getElementById('statusText');
    if (lastSyncAt) {
        const timeStr = new Date(lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        statusEl.textContent = pendingTotal > 0 ? `Synced ${timeStr} (+${pendingTotal}s queued)` : `Synced ${timeStr}`;
    } else {
        statusEl.textContent = pendingTotal > 0 ? `${pendingTotal}s queued` : 'Waiting for sync';
    }
}

document.getElementById('syncBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'SYNC_NOW' }, () => {
        renderPopup();
    });
});

document.addEventListener('DOMContentLoaded', renderPopup);
