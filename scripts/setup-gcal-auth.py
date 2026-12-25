#!/usr/bin/env python3
"""One-time local OAuth setup script for Habit Orbit Google Calendar sync.

Usage:
    python3 scripts/setup-gcal-auth.py

Reads GCAL_CREDENTIALS_PATH (or ${DATA_DIR:-~/.local/share/habit-tracking}/gcal_credentials.json),
requests only the minimal `calendar.app.created` scope, creates or reuses the dedicated
"Habit Orbit" secondary calendar, and writes GCAL_TOKEN_PATH with mode 0600.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

SCOPES = ["https://www.googleapis.com/auth/calendar.app.created"]
CALENDAR_SUMMARY = "Habit Orbit"
DEFAULT_TIMEZONE = "America/Sao_Paulo"


def _resolve_data_dir() -> Path:
    raw = os.environ.get("DATA_DIR", "").strip()
    if raw:
        return Path(raw).expanduser()
    return Path.home() / ".local" / "share" / "habit-tracking"


def _resolve_credentials_path() -> Path:
    raw = os.environ.get("GCAL_CREDENTIALS_PATH", "").strip()
    if raw:
        return Path(raw).expanduser()
    return _resolve_data_dir() / "gcal_credentials.json"


def _resolve_token_path() -> Path:
    raw = os.environ.get("GCAL_TOKEN_PATH", "").strip()
    if raw:
        return Path(raw).expanduser()
    return _resolve_data_dir() / "gcal_token.json"


def _resolve_timezone() -> str:
    tz = os.environ.get("TZ", "").strip()
    return tz if tz else DEFAULT_TIMEZONE


def _load_existing_calendar_id(token_path: Path) -> str | None:
    if not token_path.exists():
        return None
    try:
        data = json.loads(token_path.read_text(encoding="utf-8"))
        cal_id = data.get("calendar_id") if isinstance(data, dict) else None
        return str(cal_id).strip() if cal_id else None
    except (OSError, ValueError, TypeError):
        return None


def main() -> int:
    creds_path = _resolve_credentials_path()
    token_path = _resolve_token_path()
    tz_name = _resolve_timezone()

    if not creds_path.exists():
        print(
            f"Error: OAuth credentials file not found at {creds_path}\n"
            "Download a Desktop app OAuth client JSON from Google Cloud Console and save it there.",
            file=sys.stderr,
        )
        return 1

    try:
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
    except ImportError as exc:
        print(
            f"Error: Missing Google Calendar dependencies ({exc}).\n"
            "Install them with: .venv/bin/pip install -r requirements.txt",
            file=sys.stderr,
        )
        return 1

    print(f"Starting OAuth flow with scope: {SCOPES[0]}")
    flow = InstalledAppFlow.from_client_secrets_file(str(creds_path), SCOPES)
    creds = flow.run_local_server(port=0)

    service = build("calendar", "v3", credentials=creds, cache_discovery=False)
    existing_calendar_id = _load_existing_calendar_id(token_path)
    calendar_id: str | None = None

    if existing_calendar_id:
        try:
            service.calendars().get(calendarId=existing_calendar_id).execute()
            calendar_id = existing_calendar_id
            print(f"Reusing existing '{CALENDAR_SUMMARY}' calendar: {calendar_id}")
        except Exception:
            print("Stored calendar_id is no longer accessible; creating a new one.")

    if not calendar_id:
        created = (
            service.calendars()
            .insert(
                body={
                    "summary": CALENDAR_SUMMARY,
                    "description": "One-way reminders managed by Habit Orbit.",
                    "timeZone": tz_name,
                }
            )
            .execute()
        )
        calendar_id = str(created["id"])
        print(f"Created dedicated '{CALENDAR_SUMMARY}' calendar: {calendar_id}")

    token_data = json.loads(creds.to_json())
    token_data["calendar_id"] = calendar_id

    token_path.parent.mkdir(parents=True, exist_ok=True)
    token_path.write_text(json.dumps(token_data, indent=2), encoding="utf-8")
    os.chmod(token_path, 0o600)

    print(f"Saved token with permissions 0600 to: {token_path}")
    print("\nNext steps:")
    print("  1. Restart or start Habit Orbit backend/Docker container.")
    print("  2. Verify status: curl http://127.0.0.1:8000/api/gcal/status")
    print("  3. Enable 'Sync to Calendar' on any habit with a reminder time (HH:MM).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
