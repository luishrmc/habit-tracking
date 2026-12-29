"""One-way fail-soft Google Calendar sync for Habit Orbit.

Uses the minimal ``calendar.app.created`` OAuth scope so Habit Orbit can only
create and manage its own dedicated secondary calendar ("Habit Orbit") and
never reads or modifies the user's primary calendar.
"""

from __future__ import annotations

import json
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

from backend.database import get_db_path

SCOPES = ["https://www.googleapis.com/auth/calendar.app.created"]
CALENDAR_SUMMARY = "Habit Orbit"
DEFAULT_TIMEZONE = "America/Sao_Paulo"

_last_error: str | None = None


def get_data_dir() -> Path:
    """Resolve the Orbit data directory from DATA_DIR or DB_PATH's parent."""
    raw = os.environ.get("DATA_DIR", "").strip()
    if raw:
        return Path(raw).expanduser()
    return Path(get_db_path()).parent


def get_credentials_path() -> Path:
    """Resolve the Google OAuth client secrets path."""
    raw = os.environ.get("GCAL_CREDENTIALS_PATH", "").strip()
    if raw:
        return Path(raw).expanduser()
    return get_data_dir() / "gcal_credentials.json"


def get_token_path() -> Path:
    """Resolve the Google OAuth token JSON path."""
    raw = os.environ.get("GCAL_TOKEN_PATH", "").strip()
    if raw:
        return Path(raw).expanduser()
    return get_data_dir() / "gcal_token.json"


def get_timezone_name() -> str:
    """Resolve the configured local IANA timezone name."""
    tz = os.environ.get("TZ", "").strip()
    return tz if tz else DEFAULT_TIMEZONE


def get_last_error() -> str | None:
    """Return the most recent fail-soft Google Calendar error message."""
    return _last_error


def _set_last_error(message: str | None) -> None:
    global _last_error
    _last_error = message


def is_configured() -> bool:
    """Return True when the OAuth client credentials file exists on disk."""
    return get_credentials_path().exists()


def _read_token_data() -> dict[str, Any] | None:
    """Read token JSON from disk if present and valid."""
    token_path = get_token_path()
    if not token_path.exists():
        return None
    try:
        parsed = json.loads(token_path.read_text(encoding="utf-8"))
        return parsed if isinstance(parsed, dict) else None
    except (OSError, ValueError, TypeError):
        return None


def _write_token_data(data: dict[str, Any]) -> None:
    """Write token JSON to disk with restrictive 0600 permissions."""
    token_path = get_token_path()
    token_path.parent.mkdir(parents=True, exist_ok=True)
    token_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    os.chmod(token_path, 0o600)


def _extract_http_status(exc: Exception) -> int | None:
    """Extract an HTTP status code from a Google API error or mock exception."""
    resp = getattr(exc, "resp", None)
    status = getattr(resp, "status", None)
    if status is None:
        status = getattr(exc, "status_code", None)
    try:
        return int(status) if status is not None else None
    except (ValueError, TypeError):
        return None


def get_status(synced_count: int = 0) -> dict[str, object]:
    """Return the current Google Calendar integration status snapshot."""
    configured = is_configured()
    token_data = _read_token_data()
    raw_cal_id = token_data.get("calendar_id") if token_data else None
    calendar_id = str(raw_cal_id).strip() if raw_cal_id else None
    connected = bool(token_data and calendar_id)
    return {
        "configured": configured,
        "connected": connected,
        "calendar_id": calendar_id,
        "synced_count": max(0, int(synced_count)),
        "last_error": _last_error,
    }


def _build_service() -> tuple[Any, str] | None:
    """Lazily import Google client libs, refresh token if needed, and return (service, calendar_id)."""
    token_data = _read_token_data()
    if not token_data:
        return None
    calendar_id = str(token_data.get("calendar_id") or "").strip()
    if not calendar_id:
        return None

    try:
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from googleapiclient.discovery import build
    except ImportError as exc:
        _set_last_error(f"Google Calendar dependencies missing: {exc}")
        return None

    try:
        creds = Credentials.from_authorized_user_info(token_data, SCOPES)
        if not creds.valid:
            if creds.expired and creds.refresh_token:
                creds.refresh(Request())
                refreshed = json.loads(creds.to_json())
                refreshed["calendar_id"] = calendar_id
                _write_token_data(refreshed)
            else:
                _set_last_error("Google Calendar token is invalid or missing refresh_token.")
                return None
        service = build("calendar", "v3", credentials=creds, cache_discovery=False)
        return service, calendar_id
    except Exception as exc:  # pragma: no cover - defensive fail-soft guard
        _set_last_error(str(exc))
        return None


def build_event_body(
    habit_row: dict[str, Any],
    reference_date: date,
    tz_name: str | None = None,
) -> dict[str, Any]:
    """Build a Google Calendar event payload using local naive datetime + IANA timezone."""
    effective_tz = (tz_name or get_timezone_name()).strip() or DEFAULT_TIMEZONE
    emoji = str(habit_row.get("emoji") or "").strip()
    name = str(habit_row.get("name") or "Habit").strip()
    summary = f"{emoji} {name}".strip()

    reminder_time = str(habit_row.get("reminder_time") or "08:00").strip()
    hour_str, minute_str = reminder_time.split(":")
    duration_minutes = int(habit_row.get("duration_minutes") or 30)
    reminder_before = int(habit_row.get("reminder_minutes_before") or 0)
    habit_type = str(habit_row.get("habit_type") or "positive")

    start_dt = datetime(
        reference_date.year,
        reference_date.month,
        reference_date.day,
        int(hour_str),
        int(minute_str),
    )
    end_dt = start_dt + timedelta(minutes=duration_minutes)

    recurrence = ["RRULE:FREQ=WEEKLY"] if habit_type == "scheduled" else ["RRULE:FREQ=DAILY"]

    return {
        "summary": summary,
        "description": f"Habit Orbit reminder ({habit_type})",
        "start": {
            "dateTime": start_dt.strftime("%Y-%m-%dT%H:%M:00"),
            "timeZone": effective_tz,
        },
        "end": {
            "dateTime": end_dt.strftime("%Y-%m-%dT%H:%M:00"),
            "timeZone": effective_tz,
        },
        "recurrence": recurrence,
        "reminders": {
            "useDefault": False,
            "overrides": [
                {
                    "method": "popup",
                    "minutes": reminder_before,
                }
            ],
        },
    }


def sync_habit_event(
    habit_row: dict[str, Any],
    reference_date: date | None = None,
) -> str | None:
    """Create or update a recurring event for a habit in the Habit Orbit calendar.

    Fail-soft: returns the Google Calendar event ID on success, or None if
    sync is disabled, unconfigured, or encounters an API error (never raises).
    """
    if not habit_row.get("sync_to_calendar") or not habit_row.get("reminder_time"):
        return None

    client = _build_service()
    if client is None:
        return None
    service, calendar_id = client

    ref_date = reference_date or date.today()
    body = build_event_body(habit_row, ref_date)
    existing_event_id = habit_row.get("gcal_event_id")

    try:
        if existing_event_id:
            try:
                updated = (
                    service.events()
                    .update(calendarId=calendar_id, eventId=str(existing_event_id), body=body)
                    .execute()
                )
                _set_last_error(None)
                return str(updated.get("id") or existing_event_id)
            except Exception as exc:
                if _extract_http_status(exc) not in (404, 410):
                    raise
        created = service.events().insert(calendarId=calendar_id, body=body).execute()
        _set_last_error(None)
        event_id = created.get("id")
        return str(event_id) if event_id else None
    except Exception as exc:
        _set_last_error(str(exc))
        return None


def delete_habit_event(event_id: str | None) -> bool:
    """Best-effort delete of an event from the dedicated Habit Orbit calendar.

    Never raises. Treats HTTP 404/410 as already deleted and returns True.
    """
    if not event_id:
        return False

    client = _build_service()
    if client is None:
        return False
    service, calendar_id = client

    try:
        service.events().delete(calendarId=calendar_id, eventId=str(event_id)).execute()
        _set_last_error(None)
        return True
    except Exception as exc:
        if _extract_http_status(exc) in (404, 410):
            _set_last_error(None)
            return True
        _set_last_error(str(exc))
        return False


def reconcile_all_habits(
    habit_rows: list[dict[str, Any]],
    reference_date: date | None = None,
) -> dict[str, Any]:
    """Reconcile all active habits against the dedicated Habit Orbit calendar.

    Returns counts plus ``updated_event_ids`` mapping ``habit_id -> new_event_id | None``
    so callers can persist changes back into ``habits.config_json``.
    """
    ref_date = reference_date or date.today()
    created = 0
    updated = 0
    deleted = 0
    errors = 0
    updated_event_ids: dict[int, str | None] = {}

    if not _read_token_data():
        return {
            "created": 0,
            "updated": 0,
            "deleted": 0,
            "errors": 0,
            "last_error": _last_error,
            "updated_event_ids": {},
        }

    for row in habit_rows:
        habit_id = int(row["id"])
        is_archived = bool(row.get("archived_at"))
        wants_sync = (not is_archived) and bool(row.get("sync_to_calendar")) and bool(row.get("reminder_time"))
        existing_event_id = row.get("gcal_event_id")

        if wants_sync:
            new_event_id = sync_habit_event(row, reference_date=ref_date)
            if new_event_id:
                if existing_event_id and new_event_id == existing_event_id:
                    updated += 1
                else:
                    created += 1
                if new_event_id != existing_event_id:
                    updated_event_ids[habit_id] = new_event_id
            else:
                errors += 1
        elif existing_event_id:
            if delete_habit_event(str(existing_event_id)):
                deleted += 1
                updated_event_ids[habit_id] = None
            else:
                errors += 1

    return {
        "created": created,
        "updated": updated,
        "deleted": deleted,
        "errors": errors,
        "last_error": _last_error,
        "updated_event_ids": updated_event_ids,
    }
