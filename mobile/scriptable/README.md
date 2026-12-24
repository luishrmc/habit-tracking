# Orbit — iPhone Scriptable Widget (1.8+)

A lightweight, read-only iOS Home Screen widget for **Orbit** built for **Scriptable 1.8+** on iPhone 12 (JavaScriptCore only, zero external dependencies).

## Setup on iPhone

1. Install **Scriptable** from the App Store (v1.8+).
2. Ensure **Tailscale** is installed, signed in, and connected on your iPhone (works on Wi-Fi and 5G).
3. Copy the contents of [`habit-widget.js`](./habit-widget.js):
   - Open Scriptable → tap **+** (top right) → paste the script.
   - Rename the script to **Orbit Habits** and tap **Done**.
4. Tap **Orbit Habits** once inside Scriptable to preview the Medium widget and confirm it loads from `GET /api/widget/summary`.

## Add to Home Screen

1. Long-press your iPhone Home Screen → tap **+** (or **Edit → Add Widget**).
2. Search for **Scriptable** and choose **Small** or **Medium**.
3. Tap the placed widget to configure it:
   - **Script**: `Orbit Habits`
   - **When Interacting**: `Open URL` (tapping opens Orbit in Safari/PWA)
4. Tap outside the card to save.

## Raspberry Pi Migration

Only **one line** at the top of `habit-widget.js` needs to change when migrating Orbit to a Raspberry Pi:

```js
const BASE_URL = "https://<new-pi-host>.<tailnet>.ts.net:8000";
```

No other changes are required — the widget omits `?today=` so the backend's `TZ=America/Sao_Paulo` remains the single source of truth for local day boundaries.
