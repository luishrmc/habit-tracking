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
2. Search for **Scriptable** and choose **Small** (3 habits), **Medium** (6 habits), or **Large** (up to **12 habits in a compact 2-column card grid**).
3. Long-press the placed widget → **Edit Widget**:
   - **Script**: `Orbit Habits`
   - **When Interacting**: `Open URL`
   - **URL**: `https://g15.tail41ba90.ts.net:8000`
4. Tap outside the card to save.

## Offline Snapshot Cache & Refresh Behavior

- **Fast read-only dashboard**: Tapping anywhere on the widget opens Orbit at `BASE_URL` for instant check-ins and timer controls.
- **Local snapshot cache**: On every successful fetch, the script saves a lightweight JSON snapshot (`orbit-widget-cache.json`) via `FileManager.local()`. If a network request fails or times out (for example, while Tailscale is reconnecting), the widget renders the last known snapshot with an amber **`Cached · HH:MM`** footer label (`C HH:MM` on Small) instead of an error screen. The **`OFFLINE`** card only appears when no cached snapshot exists.
- **Background refresh throttling**: The widget requests `refreshAfterDate` every 5 minutes and bypasses HTTP caches, displaying **`Updated HH:MM`** in the footer (`HH:MM` on Small) when live. iOS WidgetKit still throttles automatic background refreshes to conserve battery. For silent background updates, you can add an iOS **Shortcuts Automation** (e.g., *App Closed: Safari* or *Time of Day*) → **Scriptable: Run Script** (`Orbit Habits`, with **Run In App: OFF**).

## Avoiding Tab Sprawl (Home Screen PWA)

On iOS, third-party browsers like **Chrome** always open external widget URLs in a new tab instead of reusing an existing Orbit tab. To avoid accumulating duplicate tabs:

1. Open `https://g15.tail41ba90.ts.net:8000` in **Safari** on your iPhone.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Launch **Habit Orbit** as a standalone Home Screen PWA for fast, full-screen check-ins with no tab sprawl.

## iOS Shortcuts Daily Reminder (Time of Day)

Use the read-only reminders endpoint to trigger a daily push notification only when you still have habits left to check in:

- **Endpoint**: `https://<your-tailnet-host>:8000/api/reminders`
- **Shortcut steps**:
  1. **Get Contents of URL** → `https://<your-tailnet-host>:8000/api/reminders`
  2. **Get Dictionary Value** → get `remaining_count` from *Contents of URL*
  3. **Get Dictionary Value** → get `message` from *Contents of URL*
  4. **If** `remaining_count` is greater than `0` → **Show Notification** (`message`)
- **Automation**: Open **Shortcuts** → **Automation** → **+** → **Time of Day** (e.g., `20:00`) → select **Run Immediately** → assign the shortcut above.

## Raspberry Pi Migration

Only **one line** at the top of `habit-widget.js` needs to change when migrating Orbit to a Raspberry Pi:

```js
const BASE_URL = "https://<new-pi-host>.<tailnet>.ts.net:8000";
```

No other changes are required — the widget omits `?today=` so the backend's `TZ=America/Sao_Paulo` remains the single source of truth for local day boundaries.
