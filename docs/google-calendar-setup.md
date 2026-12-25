# Google Calendar Sync Setup (One-Way)

Habit Orbit supports **one-way, fail-soft** syncing from your habits to a dedicated secondary Google Calendar named **`Habit Orbit`**.

## Why `calendar.app.created`?

The integration uses the minimal OAuth scope:

```text
https://www.googleapis.com/auth/calendar.app.created
```

This restricts Habit Orbit so it can **only create and manage its own `"Habit Orbit"` calendar**. It can never read, modify, or delete events on your primary Google Calendar or personal meetings.

---

## 1. Google Cloud Console Setup

Follow the exact **Google Auth platform** steps below:

### Step A — Enable the Google Calendar API
1. Open [Google Cloud Console](https://console.cloud.google.com/) and create (or select) a project.
2. Go to **Quick access → APIs & Services → Library**.
3. Search for **Google Calendar API** and click **Enable**.

### Step B — Configure `Google Auth platform → Branding`
*(Required before Google lets you switch the app to production.)*
- **App name:** `Habit Orbit`
- **User support email:** your Gmail address
- **Application home page:** valid `https://` URL (e.g., `https://github.com/luishrmc/habit-tracking`)
- **Application privacy policy link:** valid `https://` URL (e.g., `https://github.com/luishrmc/habit-tracking/blob/main/README.md`) — *do not accidentally put this only in Terms of service*
- **Authorized domain:** `github.com` (matching the URLs above)
- **Developer contact information:** your Gmail address
- Leave **App logo** blank to avoid triggering unnecessary verification.
- Click **Save**.

### Step C — Switch to Production (`Google Auth platform → Audience`)
1. Open **Google Auth platform → Audience**.
2. Click **Publish app** → **In production**.
   - Staying in **Testing** causes refresh tokens to expire roughly every **7 days**.

> **Security note:** Unverified production apps are not publicly listed. Nobody can consume the `0 / 100` user cap without your private OAuth Client ID, and the `calendar.app.created` scope only lets each authorizing user grant access to secondary calendars in *their own* Google account.

### Step D — Create a Desktop App OAuth Client
1. Go to **Google Auth platform → Clients** (or **APIs & Services → Credentials → Create Credentials → OAuth client ID**).
2. Choose **Desktop app** (not *Web application* — loopback authorization works locally without public ports or Tailscale Funnel).
3. Download the JSON file and save it outside the Git repo:
   ```bash
   mkdir -p ~/.local/share/habit-tracking
   mv ~/Downloads/client_secret_*.json ~/.local/share/habit-tracking/gcal_credentials.json
   chmod 600 ~/.local/share/habit-tracking/gcal_credentials.json
   ```
   *(Never commit credentials or token files — `.gitignore` already excludes `*credentials*.json` and `*token*.json`.)*

---

## 2. Run One-Time Local Auth on Ubuntu

Install dependencies (if not already in `.venv`) and run the helper script:

```bash
.venv/bin/pip install -r requirements.txt
.venv/bin/python scripts/setup-gcal-auth.py
```

When your browser opens:
- You will see the expected **"Google hasn't verified this app"** warning.
- Click **Advanced → Go to Habit Orbit (unsafe) → Continue**.

The script automatically:
1. Authorizes only `https://www.googleapis.com/auth/calendar.app.created`.
2. Creates (or reuses) the dedicated secondary calendar named **`Habit Orbit`** using `TZ` (default `America/Sao_Paulo`).
3. Writes `~/.local/share/habit-tracking/gcal_token.json` (including `calendar_id`) with restrictive mode **`0600`**.

### Optional Environment Variable Overrides
- `DATA_DIR` — base data directory (default `~/.local/share/habit-tracking`)
- `GCAL_CREDENTIALS_PATH` — custom credentials file path
- `GCAL_TOKEN_PATH` — custom token file path
- `TZ` — timezone for calendar events (default `America/Sao_Paulo`)

---

## 3. Verify Integration & iPhone 12 Visibility

1. Pull-to-refresh **Habit Orbit** and confirm the status bar (`#gcalStatusBar`) shows emerald **`Calendar Connected`**.
2. Edit a habit → toggle **`Sync to Google Calendar`** ON → set **`Reminder Time`** (`HH:MM`), **`Duration`**, and **`Notify before`** → **Save**.
3. Tap **`Sync Now`** (or check via CLI):
   ```bash
   curl -s https://g15.tail41ba90.ts.net:8000/api/gcal/status | python3 -m json.tool
   curl -s -X POST https://g15.tail41ba90.ts.net:8000/api/gcal/sync | python3 -m json.tool
   ```
4. **iPhone 12 visibility:** Open **Google Calendar** (or **Apple Calendar** synced to your Google account) and ensure the **`"Habit Orbit"`** secondary calendar is checked/visible so events and notifications appear in your iOS Calendar widget.

---

## 4. Troubleshooting

| Symptom | Cause & Fix |
|---|---|
| **`Error 403: access_denied`** | App is still in **Testing** mode without your email under **Test users**, or needs to be switched to **In production** under **Google Auth platform → Audience**. |
| **`Publish app` button disabled / greyed out** | Missing **Application privacy policy link** (or one of the other required fields) under **Google Auth platform → Branding**. Make sure it's not pasted only in *Terms of service*. |
| **`Sync Now` seems to do nothing / `0 created`** | Confirm `#gcalStatusBar` is emerald **Calendar Connected**, verify at least one habit has **Sync to Google Calendar** toggled ON with a **Reminder Time**, and inspect: `curl -s -X POST https://g15.tail41ba90.ts.net:8000/api/gcal/sync` and `docker compose logs --tail=50 habit-tracking`. |
| **Orphan event left behind after disabling/archiving offline** | Disabling sync or archiving clears `gcal_event_id` locally even if a transient outage blocked deletion. Delete the leftover event manually in the **`"Habit Orbit"`** calendar. |

---

## 5. Migrating to Raspberry Pi (`linux/arm64`)

Copy both OAuth files alongside your SQLite database inside `${DATA_DIR}` over SSH:

```bash
scp ~/.local/share/habit-tracking/gcal_credentials.json \
    ~/.local/share/habit-tracking/gcal_token.json \
    pi@raspberrypi:~/.local/share/habit-tracking/
ssh pi@raspberrypi "chmod 600 ~/.local/share/habit-tracking/gcal_*.json"
```

Because `docker-compose.yml` mounts `${DATA_DIR:-${HOME}/.local/share/habit-tracking}:/data`, Habit Orbit detects both files immediately with zero re-auth needed.
