# Google Calendar Sync Setup (One-Way)

Habit Orbit supports **one-way, fail-soft** syncing from your habits to a dedicated secondary Google Calendar named **`Habit Orbit`**.

## Why `calendar.app.created`?

The integration uses the minimal OAuth scope:

```
https://www.googleapis.com/auth/calendar.app.created
```

This restricts Habit Orbit so it can **only create and manage its own `"Habit Orbit"` calendar**. It can never read, modify, or delete events on your primary Google Calendar.

---

## 1. Google Cloud Console Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create (or select) a project.
2. Enable the **Google Calendar API** under **APIs & Services → Library**.
3. Configure **OAuth consent screen**:
   - Choose **External** (for personal Gmail accounts).
   - Fill in app name (`Habit Orbit`) and your email.
   - Add the scope `https://www.googleapis.com/auth/calendar.app.created`.
   - **Important:** Switch publishing status from **Testing** to **In production** so your refresh token does not expire every 7 days. (Google may show an "unverified app" warning only for your own account during the one-time setup — click *Advanced → Go to Habit Orbit*.)
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Desktop app**
   - Download the JSON file and save it as:
     ```bash
     ~/.local/share/habit-tracking/gcal_credentials.json
     chmod 600 ~/.local/share/habit-tracking/gcal_credentials.json
     ```
   *(Never commit credentials or token JSON files — `.gitignore` already excludes `*credentials*.json` and `*token*.json`.)*

---

## 2. Run One-Time Local Auth on Ubuntu

Install dependencies (if not already installed in `.venv`) and run the helper script:

```bash
.venv/bin/pip install -r requirements.txt
.venv/bin/python scripts/setup-gcal-auth.py
```

The script will:
1. Open your browser to authorize the `calendar.app.created` scope.
2. Create (or reuse) a dedicated secondary calendar named **`Habit Orbit`** with your configured `TZ` (default `America/Sao_Paulo`).
3. Save the refresh token and `calendar_id` to `~/.local/share/habit-tracking/gcal_token.json` with mode `0600`.

Optional environment variable overrides:
- `DATA_DIR` — base data directory (default `~/.local/share/habit-tracking`)
- `GCAL_CREDENTIALS_PATH` — custom credentials file path
- `GCAL_TOKEN_PATH` — custom token file path
- `TZ` — timezone for calendar events (default `America/Sao_Paulo`)

---

## 3. Verify Integration

Check status via the API:

```bash
curl -s http://127.0.0.1:8000/api/gcal/status | python3 -m json.tool
```

Expected response when ready:

```json
{
  "configured": true,
  "connected": true,
  "calendar_id": "...",
  "synced_count": 0,
  "last_error": null
}
```

To trigger a full one-way reconciliation manually:

```bash
curl -s -X POST http://127.0.0.1:8000/api/gcal/sync | python3 -m json.tool
```

---

## 4. Migrating to Raspberry Pi Later

Copy your data directory secrets securely over SSH (do **not** commit them to Git):

```bash
scp ~/.local/share/habit-tracking/gcal_credentials.json \
    ~/.local/share/habit-tracking/gcal_token.json \
    pi@raspberrypi:~/.local/share/habit-tracking/
ssh pi@raspberrypi "chmod 600 ~/.local/share/habit-tracking/gcal_*.json"
```

Because `docker-compose.yml` mounts `${DATA_DIR:-${HOME}/.local/share/habit-tracking}:/data`, Habit Orbit will immediately detect both files inside the container with zero re-auth needed.
