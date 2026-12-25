#!/usr/bin/env bash
# WAL-safe SQLite backup script for Orbit Habit Tracking.
#
# Raspberry Pi / Ubuntu cron example (daily at 03:00 local time):
#   0 3 * * * DB_PATH="$HOME/.local/share/habit-tracking/habits.db" \
#             BACKUP_DIR="$HOME/.local/share/habit-tracking/backups" \
#             KEEP_DAYS=14 \
#             /path/to/habit-tracking/scripts/backup-db.sh >> "$HOME/.local/share/habit-tracking/backup.log" 2>&1

set -euo pipefail

DB_PATH="${DB_PATH:-$HOME/.local/share/habit-tracking/habits.db}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/.local/share/habit-tracking/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"

if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "Error: sqlite3 is required but not installed." >&2
  exit 1
fi

if [[ ! -f "$DB_PATH" ]]; then
  echo "Error: database file not found at '$DB_PATH'." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"

TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
OUT_FILE="${BACKUP_DIR}/habits-${TIMESTAMP}.db"

sqlite3 "$DB_PATH" ".backup '${OUT_FILE}'"

# Prune old backups beyond KEEP_DAYS.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'habits-*.db' -mtime +"$KEEP_DAYS" -delete

echo "Backup created: ${OUT_FILE}"
