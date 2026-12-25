# Habit Orbit — iPhone Scriptable Widget (1.8+)

A lightweight, read-only iOS Home Screen widget for **Habit Orbit** built for **Scriptable 1.8+** on iPhone 12 (strict JavaScriptCore — no `fetch()`, no DOM/`window`/`document`, no `toISOString()`, zero external dependencies).

## Setup on iPhone

1. Install **Scriptable** from the App Store (v1.8+).
2. Ensure **Tailscale** is installed, signed in, and connected on your iPhone (works on Wi-Fi and 5G).
3. Copy the contents of [`habit-widget.js`](./habit-widget.js):
   - Open Scriptable → tap **+** (top right) → paste the script.
   - Rename the script to **Orbit Habits** and tap **Done**.
4. Tap **Orbit Habits** once inside Scriptable to preview and confirm it loads from `GET /api/widget/summary`.

## Add to Home Screen

1. Long-press your iPhone Home Screen → tap **+** (or **Edit → Add Widget**).
2. Search for **Scriptable** and choose **Small** (3 habits, or 1 focused habit via `Parameter`), **Medium** (6 habits), or **Large** (up to **12 habits in a compact 2-column card grid**).
3. Long-press the placed widget → **Edit Widget**:
   - **Script:** `Orbit Habits`
   - **When Interacting:** `Open URL`
   - **URL:** `https://g15.tail41ba90.ts.net:8000`
   - **Parameter** *(optional, Small widget only)*: set to a habit **ID** (e.g., `55`) or **case-insensitive name** (e.g., `Read`) to render a focused single-habit card. Leave blank (or if no habit matches) to show the default Small list.
4. Tap outside the card to save.

## Features & Cache Behavior

- **Generic `display_badge` & `top_streak_unit`:** Works across all 8 habit types (`p. 41–60`, `3/4 wk`, `L7–8`, `5/8`, `2/3`, `12d`, `4/5`) while keeping `WidgetHabitItem` locked at 13 top-level keys. Footer streak displays `d` or `w` using `top_streak_unit`.
- **Fast read-only dashboard:** Tapping anywhere on the widget opens Orbit at `BASE_URL` for instant check-ins (`OPEN_URL_ON_TAP = false` inside individual rows).
- **Local snapshot cache:** On every successful fetch, the script saves `orbit-widget-cache.json` via `FileManager.local()`. If a request fails or times out (for example, while Tailscale is reconnecting), it renders the last snapshot with an amber **`Cached · HH:MM`** footer (`C HH:MM` on Small). The **`OFFLINE`** screen appears only when no cache exists.
- **Background refresh throttling:** Requests `refreshAfterDate` every 5 minutes and bypasses HTTP caches, showing **`Updated HH:MM`** (`HH:MM` on Small) when live.

## Avoiding Tab Sprawl (Standalone Safari PWA)

On iOS, third-party browsers like **Chrome** open external widget URLs in a new tab every time. To avoid duplicate tabs:

1. Open `https://g15.tail41ba90.ts.net:8000` in **Safari** on your iPhone.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Launch **Habit Orbit** as a standalone Home Screen PWA for full-screen check-ins with no tab sprawl.

## iOS Shortcuts Automations

### 1. Silent Widget Refresh (*App Closed* or *Time of Day*)
- **Action:** **Scriptable: Run Script** → `Orbit Habits` (**Run In App: OFF**).
- **Trigger:** Open **Shortcuts → Automation → +** → choose **App** (select **Safari** / **Habit Orbit** → *Is Closed*) or **Time of Day** → **Run Immediately**.
  *(Note: standalone Home Screen PWAs may not always fire the Safari app trigger cleanly on every iOS version; pairing with a *Time of Day* trigger keeps widgets reliably fresh.)*

### 2. Daily Reminder Notification (`GET /api/reminders`)
Triggers a native iOS notification **only** when actionable habits remain incomplete (excludes completed items and passive `clean_streak` habits):

- **Endpoint:** `https://<your-tailnet-host>:8000/api/reminders` (`Cache-Control: no-store`)
- **Shortcut steps:**
  1. **Get Contents of URL** → `https://<your-tailnet-host>:8000/api/reminders`
  2. **Get Dictionary Value** → `remaining_count` from *Contents of URL*
  3. **Get Dictionary Value** → `message` from *Contents of URL*
  4. **If** `remaining_count` is greater than `0` → **Show Notification** (`message`)
- **Automation:** **Shortcuts → Automation → + → Time of Day** (e.g., `20:00`) → **Run Immediately** → assign the shortcut above.

## Raspberry Pi Migration

Only **one line** at the top of `habit-widget.js` needs to change when migrating Orbit to a Raspberry Pi:

```js
const BASE_URL = "https://<new-pi-host>.<tailnet>.ts.net:8000";
```

The widget omits `?today=` so the backend's `TZ=America/Sao_Paulo` remains the single source of truth for local day boundaries.
