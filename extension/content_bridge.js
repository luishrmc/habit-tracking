window.addEventListener('message', event => {
    if (event.source !== window || !event.data || event.data.type !== 'ORBIT_OPEN_MINI_POPUP') {
        return;
    }

    window.postMessage({ type: 'ORBIT_OPEN_MINI_POPUP_ACK', ok: true }, window.location.origin);
    chrome.runtime.sendMessage({ type: 'OPEN_MINI_POPUP' }, () => {
        void chrome.runtime.lastError;
    });
});
