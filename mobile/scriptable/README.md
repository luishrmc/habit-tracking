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
2. Search for **Scriptable** and choose one of the 3 supported sizes (plus `extraLarge` → `large` fallback):
   - **Small (`2×2`)** — Up to 3 habits, or **1 focused habit** via `Parameter` with urgent status cue (`DONE` / `TODAY` / `CRACKING` / `LOST` / `REST`), top-right `2×` hero ranked crest (`88×88` px rendered at `38×38` pt), and next-medal progress line.
   - **Medium (`4×2`)** *(recommended for Home Screen with app rows below)* — Horizontal `2×` canvas (`676×316` px) with a compact single-row header (urgent status pill + KPI ratio + `+N more` pill when habits overflow), **2×2 per-habit visual status cards** (capped at 4 prioritized habits with ranked crests + progress sub-lines), and a slim highlight footer showing the closest upcoming or highest earned medal.
   - **Large (`4×4`)** — `2×` canvas (`676×708` px) with adaptive habit density: **1–6 habits** render in generous `42pt` 2-column cards, **7+ habits** shift to compact `32pt` cards capped at 10 with a **`+N more in Orbit`** footer chip, plus headline pill, progress bar, and the **Medal Shelf footer** (up to 4 `featured_badges`).
   - **Extra Large / unknown family** — Automatically falls back to the **Large** layout via `resolveWidgetFamily`.
3. Long-press the placed widget → **Edit Widget**:
   - **Script:** `Orbit Habits`
   - **When Interacting:** `Open URL`
   - **URL:** `https://g15.tail41ba90.ts.net:8000`
   - **Parameter** *(optional, Small widget only)*: set to a habit **ID** (e.g., `55`) or **case-insensitive name** (e.g., `Read`) to render a focused single-habit card. Leave blank (or if no habit matches) to show the default Small list.
4. Tap outside the card to save.

## Features & Cache Behavior

- **Crisp `2×` `DrawContext` Visual-State Themes:** Every widget size renders a pure, opaque `2×` `DrawContext` background (`opaque = true`, `respectScreenScale = false`, clamped up to `676×708`: Small `316×316`, Medium `676×316`, Large/`extraLarge` `676×708` — zero `LinearGradient`, zero external images) driven by `visual_state.status` from `GET /api/widget/summary`:
  - `thriving` — Deep `--orbit-*` dark bands with subtle emerald/cyan/indigo ambient glow and orbital arcs.
  - `at_risk` — Deep dark backdrop with muted amber edge glow and subtle warning rim.
  - `cracking` — Desaturated slate backdrop with crisp hairline diagonal fracture lines in the corners.
  - `broken` — Darker charcoal backdrop with heavier multi-branch corner cracks, dimmed border, and muted repair tint.
  - `shielded` — Cool-blue frosted border tint (Rest Day active) with a drawn shield accent and **zero cracks**.
- **LoL-Style Ranked Crest Medals (`drawMedalImage`):** Renders crisp `2×` (`respectScreenScale = false`, `opaque = false`, bounded `24–88px`, memoized per `emoji|tierIdOrMaterial|state|isRest|pixelSize`) beveled **hexagonal / shield ranked crests** across all 8 tier materials (`Iron`, `Bronze`, `Copper`, `Silver`, `Gold`, `Platinum`, `Obsidian`, `Diamond`, plus greyed slate for unearned/`lost`) with **4 tier-escalating flair brackets**, decay overlays (`active`, `cracked` hairline diagonal crack, `lost` dimmed cross-crack, **zero cracks on Rest**), and **real app habit emojis** drawn via `drawTextInRect` (`⭐` fallback).
- **Adaptive Scaling & Prioritization (`prioritizeHabitsForWidget`):** Habits are prioritized **lost → cracked → urgent → done → rest** (stable within each tier) so the most actionable habits always stay visible. Overflow is surfaced cleanly with **`+N more`** (Medium header pill) and **`+N more in Orbit`** (Large footer chip).
- **Per-Habit Status Card Themes (`getHabitCardTheme`):** On **Medium** and **Large** widgets, every habit card is individually tinted by its current status (priority order):
  - **`REST`** (cool blue `#38bdf8`) — Rest Day shield active; protects streaks with zero cracks.
  - **`DONE`** (emerald `#10b981`) — Completed today.
  - **`LOST`** (faded charcoal / slate `#475569`) — Streak broken; shows comeback progress (`Comeback X/3`) or rebuild prompt.
  - **`CRACK`** (`CRACKING` on Small, rose `#fb7185`) — One miss away from breaking; shows comeback progress when active.
  - **`TODAY`** (amber `#f59e0b`) — Incomplete today; actionable reminder with next-medal progress (`X/Yd → Tier`).
- **Top-Level `try/catch` Error Fallback:** Unhandled runtime errors render a safe `#0f172a` fallback widget instead of crashing iOS WidgetKit with a blank card.
- **Medium Highlight Footer & Large Medal Shelf:** Medium displays a slim footer highlighting the **closest upcoming medal** (or **highest earned medal**) alongside the live/cached timestamp. Large preserves the slim **Medal Shelf footer** showing up to **4 `featured_badges`** with tier/state labels (`Spark 3d`, `Lost`, `2/3`, `Rest`, or next threshold).
- **Small Single-Habit Card:** When `Parameter` matches a habit (by ID or case-insensitive name), the matching medal from `featured_badges` (or an `orbit` fallback ring) renders in the top-right corner with its urgent status pill (`DONE` / `TODAY` / `CRACKING` / `LOST` / `REST`) and concise next-medal progress line.
- **Generic `display_badge` & `top_streak_unit`:** Works across all 8 habit types (`p. 41–60`, `3/4 wk`, `L7–8`, `5/8`, `2/3`, `12d`, `4/5`, `Rest`) while keeping `WidgetHabitItem` locked at 13 top-level keys. Footer streak displays `d` or `w` using `top_streak_unit`.
- **Fast read-only dashboard:** Tapping anywhere on the widget opens Orbit at `BASE_URL` for instant check-ins (`OPEN_URL_ON_TAP = false` inside individual rows).
- **Local snapshot cache & legacy safety:** On every successful fetch, the script saves `orbit-widget-cache.json` via `FileManager.local()`. If a request fails or times out (for example, while Tailscale is reconnecting), it renders the last snapshot with an amber **`Cached · HH:MM`** footer (`C HH:MM` on Small). Missing or `null` `visual_state` / `featured_badges` fields in legacy caches fall back safely without throwing. The **`OFFLINE`** screen appears only when no cache exists.
- **Background refresh throttling:** Requests `refreshAfterDate` every 5 minutes and bypasses HTTP caches, showing **`Updated HH:MM`** (`HH:MM` on Small) when live.

## Updating / Refreshing in Scriptable (iPhone 12)

1. Open **Scriptable** → tap the **`...`** menu on **Orbit Habits** to open the editor.
2. Select all → paste the latest [`habit-widget.js`](./habit-widget.js) (double-check your `BASE_URL` line at the top).
3. Tap **▶ Play** once inside Scriptable to preview the updated theme & Medal Shelf, then tap **Done**.
4. iOS refreshes placed Home Screen widgets automatically on the next 5-minute window, or immediately via the **Shortcuts** silent refresh automation below.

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
