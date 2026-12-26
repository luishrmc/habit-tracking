# Operations, Backups & Raspberry Pi Migration

## 1. Automated WAL-Safe SQLite Backups

Because SQLite runs with `PRAGMA journal_mode = WAL`, never back up a live database with plain `cp`. Use [`scripts/backup-db.sh`](../scripts/backup-db.sh), which runs `sqlite3 "$DB_PATH" ".backup ..."`:

```bash
chmod +x scripts/backup-db.sh
./scripts/backup-db.sh
```

Environment variable overrides:
- `DB_PATH` (default: `$HOME/.local/share/habit-tracking/habits.db`)
- `BACKUP_DIR` (default: `$HOME/.local/share/habit-tracking/backups`)
- `KEEP_DAYS` (default: `14` — prunes older `habits-*.db` files)

Example nightly cron job (Ubuntu PC or Raspberry Pi):

```cron
0 3 * * * /home/<user>/habit-tracking/scripts/backup-db.sh >> /home/<user>/.local/share/habit-tracking/backups/backup.log 2>&1
```

### Off-Site Backup (Recommended)

Copy the resulting WAL-safe `backups/habits-*.db` snapshots (never the live `.db` file) to a second host or encrypted cloud mount:

```bash
# rsync over Tailscale / LAN to another host
rsync -avz --delete ~/.local/share/habit-tracking/backups/ backup-host:~/orbit-backups/

# Or copy encrypted/synced snapshots with rclone (e.g. cloud remote)
rclone copy ~/.local/share/habit-tracking/backups/ remote:orbit-backups/
```

---

## 2. JSON Export & Atomic Restore

- **Export:** `GET /api/export` (or toolbar **Export** button) downloads a complete JSON snapshot (`schema_version: 1`, `exported_at`, `categories`, `habits`, `completions`, `habit_log_meta`).
- **Restore:** `POST /api/import` validates `schema_version == 1` and replaces all 4 tables inside a **single SQLite transaction** (`PRAGMA foreign_keys = ON`, child-to-parent delete, parent-to-child insert). Any invalid payload or FK error rolls back with HTTP `400` and zero partial writes.

```bash
curl -s -o habit-backup.json https://g15.tail41ba90.ts.net:8000/api/export
curl -s -X POST -H "Content-Type: application/json" --data-binary @habit-backup.json \
  http://127.0.0.1:8000/api/import
```

---

## 3. Ubuntu PC → Raspberry Pi (`linux/arm64`) Migration Checklist

`Dockerfile` uses multi-arch `python:3.12-slim` with zero host-arch-only binaries.

1. **Snapshot SQLite safely** on Ubuntu:
   ```bash
   ./scripts/backup-db.sh
   ```
2. **Copy data directory files** (`.db` backup + optional Google Calendar secrets) to the Pi:
   ```bash
   ssh pi@raspberrypi "mkdir -p ~/.local/share/habit-tracking"
   LATEST_DB=$(ls -t ~/.local/share/habit-tracking/backups/habits-*.db | head -n 1)
   scp "$LATEST_DB" pi@raspberrypi:~/.local/share/habit-tracking/habits.db
   scp ~/.local/share/habit-tracking/gcal_credentials.json \
       ~/.local/share/habit-tracking/gcal_token.json \
       pi@raspberrypi:~/.local/share/habit-tracking/
   ssh pi@raspberrypi "chmod 600 ~/.local/share/habit-tracking/gcal_*.json"
   ```
3. **Clone repo & start Docker Compose** on the Pi:
   ```bash
   git clone https://github.com/luishrmc/habit-tracking.git
   cd habit-tracking
   cp .env.example .env   # Adjust DATA_DIR / PUID / PGID / TZ if needed
   docker compose up -d --build
   ```
4. **Expose via Tailscale Serve** (dedicated port, do **not** hijack `:443`):
   ```bash
   tailscale serve --bg --https=8000 http://127.0.0.1:8000
   ```
5. **Update clients:** Change `BASE_URL` in `mobile/scriptable/habit-widget.js`, update your iOS Shortcuts URL for `/api/reminders`, and re-add the Safari PWA bookmark pointing to the new `*.ts.net:8000` hostname.

---

## 4. UI & Widget Verification Lessons (`I24`, `I28`, `I33`)

Static checks (`node --check` and `design_audit_gate.py`) catch syntax and CSS token issues, but cannot verify click delegation, cache-busting, WidgetKit memory bounds, or DOM state transitions. For future UI and widget iterations, **always pair static checks with real behavioral tests**:

- **Frontend interaction & cache-busting gate:** [tests/test_frontend_interactions.mjs](../tests/test_frontend_interactions.mjs) (`12/12`), including **Check #9** which enforces uniform `?v=` query strings across the ES module import graph so cached JS/CSS served under `max-age=300` never mixes stale modules.
- **Scriptable widget render suite:** [tests/test_scriptable_widget.mjs](../tests/test_scriptable_widget.mjs) (`14/14`), validating `2×` `DrawContext` bounds (`<= 676×708` backgrounds, `<= 88×88` memoized crests), LoL-crest emoji drawing, adaptive scaling, legacy cache guards, `resolveWidgetFamily`, and the top-level `try/catch` fallback.
