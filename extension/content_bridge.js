window.addEventListener('message', event => {
    if (event.source !== window || !event.data) {
        return;
    }

    if (event.data.type === 'ORBIT_OPEN_COMPANION' || event.data.type === 'ORBIT_OPEN_MINI_POPUP') {
        const ackType = event.data.type === 'ORBIT_OPEN_COMPANION'
            ? 'ORBIT_OPEN_COMPANION_ACK'
            : 'ORBIT_OPEN_MINI_POPUP_ACK';
        window.postMessage({ type: ackType, ok: true }, window.location.origin);
        chrome.runtime.sendMessage({ type: 'OPEN_COMPANION_WINDOW' }, () => {
            void chrome.runtime.lastError;
        });
    }
});
