export function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

export function triggerCelebration() {
    if (typeof window.confetti === 'function') {
        window.confetti({ particleCount: 55, spread: 65, origin: { y: 0.7 } });
    }
}

export function showToast(message, tone = 'indigo') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    const borderColors = {
        emerald: 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200',
        amber: 'border-amber-500/40 bg-amber-950/90 text-amber-200',
        indigo: 'border-indigo-500/40 bg-slate-900/95 text-slate-100',
        slate: 'border-slate-700 bg-slate-900/95 text-slate-200'
    };
    toast.className = `pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-xs font-medium shadow-lg backdrop-blur-md transition-all duration-300 ${borderColors[tone] || borderColors.indigo}`;
    toast.innerHTML = `<span class="w-2 h-2 rounded-full bg-current"></span><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(8px)';
        setTimeout(() => toast.remove(), 300);
    }, 2600);
}
