"""Mocked unit and integration tests for one-way Google Calendar sync (I22 / M9.1)."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from backend import gcal_sync
from backend.models import WidgetHabitItem


class _FakeHttpError(Exception):
    """Minimal mock mimicking googleapiclient.errors.HttpError."""

    def __init__(self, status: int, message: str = "API error") -> None:
        super().__init__(message)
        self.resp = type("Resp", (), {"status": status})()


class _FakeEventsResource:
    """In-memory mock of Google Calendar v3 service.events()."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict[str, Any]]] = []
        self.events: dict[str, dict[str, Any]] = {}
        self._next_id = 1

    def insert(self, calendarId: str, body: dict[str, Any]):
        self.calls.append(("insert", {"calendarId": calendarId, "body": body}))
        event_id = f"evt_{self._next_id}"
        self._next_id += 1
        self.events[event_id] = dict(body)
        return type("Req", (), {"execute": lambda _self: {"id": event_id, **body}})()

    def update(self, calendarId: str, eventId: str, body: dict[str, Any]):
        self.calls.append(
            ("update", {"calendarId": calendarId, "eventId": eventId, "body": body})
        )
        if eventId not in self.events:
            def _raise(_self):
                raise _FakeHttpError(404, "Not Found")

            return type("Req", (), {"execute": _raise})()
        self.events[eventId] = dict(body)
        return type("Req", (), {"execute": lambda _self: {"id": eventId, **body}})()

    def delete(self, calendarId: str, eventId: str):
        self.calls.append(("delete", {"calendarId": calendarId, "eventId": eventId}))
        if eventId not in self.events:
            def _raise(_self):
                raise _FakeHttpError(410, "Gone")

            return type("Req", (), {"execute": _raise})()
        del self.events[eventId]
        return type("Req", (), {"execute": lambda _self: {}})()


class _FakeCalendarService:
    """Minimal mock of the Google Calendar discovery resource."""

    def __init__(self) -> None:
        self.events_resource = _FakeEventsResource()

    def events(self) -> _FakeEventsResource:
        return self.events_resource


@pytest.fixture(autouse=True)
def _reset_gcal_error() -> None:
    gcal_sync._set_last_error(None)


def test_reminder_time_and_bounds_validation(client: TestClient) -> None:
    """Invalid HH:MM values and out-of-range durations/reminders return HTTP 422."""
    for bad_time in ("25:00", "12:60", "7:00", "bad", "24:00"):
        resp = client.post(
            "/api/habits",
            json={
                "name": "Bad Time",
                "sync_to_calendar": True,
                "reminder_time": bad_time,
            },
        )
        assert resp.status_code == 422, f"Expected 422 for reminder_time={bad_time!r}"

    # duration_minutes must be 5..240
    assert (
        client.post(
            "/api/habits",
            json={"name": "Too Short", "duration_minutes": 4},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/habits",
            json={"name": "Too Long", "duration_minutes": 241},
        ).status_code
        == 422
    )

    # reminder_minutes_before must be 0..120
    assert (
        client.post(
            "/api/habits",
            json={"name": "Neg Before", "reminder_minutes_before": -1},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/habits",
            json={"name": "Too Early", "reminder_minutes_before": 121},
        ).status_code
        == 422
    )

    # Valid reminder_time succeeds
    ok = client.post(
        "/api/habits",
        json={
            "name": "Morning Stretch",
            "sync_to_calendar": True,
            "reminder_time": "07:30",
            "duration_minutes": 20,
            "reminder_minutes_before": 10,
        },
    )
    assert ok.status_code == 201
    data = ok.json()
    assert data["sync_to_calendar"] is True
    assert data["reminder_time"] == "07:30"
    assert data["duration_minutes"] == 20
    assert data["reminder_minutes_before"] == 10


def test_unconfigured_fail_soft_lifecycle(
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When credentials/token are missing, CRUD and check-ins succeed with zero 500s."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.delenv("GCAL_CREDENTIALS_PATH", raising=False)
    monkeypatch.delenv("GCAL_TOKEN_PATH", raising=False)

    created = client.post(
        "/api/habits",
        params={"today": "2026-12-25"},
        json={
            "name": "Walk Outside",
            "sync_to_calendar": True,
            "reminder_time": "08:00",
        },
    )
    assert created.status_code == 201
    hid = created.json()["id"]
    assert created.json()["gcal_event_id"] is None

    updated = client.patch(
        f"/api/habits/{hid}",
        params={"today": "2026-12-25"},
        json={"reminder_time": "08:30", "duration_minutes": 45},
    )
    assert updated.status_code == 200
    assert updated.json()["reminder_time"] == "08:30"
    assert updated.json()["duration_minutes"] == 45

    checked = client.post(
        "/api/logs",
        json={"habit_id": hid, "completed_date": "2026-12-25", "today": "2026-12-25"},
    )
    assert checked.status_code == 200
    assert checked.json()["completed"] is True

    archived = client.delete(f"/api/habits/{hid}")
    assert archived.status_code == 200

    deleted = client.delete(f"/api/habits/{hid}", params={"permanent": True})
    assert deleted.status_code == 200


def test_build_event_body_timezone_and_recurrence() -> None:
    """build_event_body uses local naive datetime + America/Sao_Paulo and proper RRULE."""
    daily_body = gcal_sync.build_event_body(
        {
            "name": "Read",
            "emoji": "📚",
            "habit_type": "positive",
            "reminder_time": "21:15",
            "duration_minutes": 45,
            "reminder_minutes_before": 10,
        },
        date(2026, 12, 25),
        tz_name="America/Sao_Paulo",
    )
    assert daily_body["summary"] == "📚 Read"
    assert daily_body["start"] == {
        "dateTime": "2026-12-25T21:15:00",
        "timeZone": "America/Sao_Paulo",
    }
    assert daily_body["end"] == {
        "dateTime": "2026-12-25T22:00:00",
        "timeZone": "America/Sao_Paulo",
    }
    assert daily_body["recurrence"] == ["RRULE:FREQ=DAILY"]
    assert daily_body["reminders"] == {
        "useDefault": False,
        "overrides": [{"method": "popup", "minutes": 10}],
    }

    weekly_body = gcal_sync.build_event_body(
        {
            "name": "Gym",
            "emoji": "🏋️",
            "habit_type": "scheduled",
            "reminder_time": "07:00",
            "duration_minutes": 60,
            "reminder_minutes_before": 15,
        },
        date(2026, 12, 25),
        tz_name="America/Sao_Paulo",
    )
    assert weekly_body["recurrence"] == ["RRULE:FREQ=WEEKLY"]
    assert weekly_body["end"]["dateTime"] == "2026-12-25T08:00:00"
    assert weekly_body["reminders"]["overrides"][0]["minutes"] == 15


def test_gcal_status_states_and_no_store_header(
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """GET /api/gcal/status reports configured/connected states with Cache-Control: no-store."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    creds_path = tmp_path / "gcal_credentials.json"
    token_path = tmp_path / "gcal_token.json"
    monkeypatch.setenv("GCAL_CREDENTIALS_PATH", str(creds_path))
    monkeypatch.setenv("GCAL_TOKEN_PATH", str(token_path))

    # Neither file exists
    r1 = client.get("/api/gcal/status")
    assert r1.status_code == 200
    assert "no-store" in r1.headers.get("cache-control", "")
    assert r1.json() == {
        "configured": False,
        "connected": False,
        "calendar_id": None,
        "synced_count": 0,
        "last_error": None,
    }

    # Only credentials exist
    creds_path.write_text("{}", encoding="utf-8")
    r2 = client.get("/api/gcal/status")
    assert r2.status_code == 200
    assert r2.json()["configured"] is True
    assert r2.json()["connected"] is False

    # Token + calendar_id exist
    token_path.write_text(
        json.dumps({"calendar_id": "cal_orbit_123"}),
        encoding="utf-8",
    )
    r3 = client.get("/api/gcal/status")
    assert r3.status_code == 200
    assert r3.json() == {
        "configured": True,
        "connected": True,
        "calendar_id": "cal_orbit_123",
        "synced_count": 0,
        "last_error": None,
    }


def test_mocked_sync_lifecycle_create_update_disable_and_reconcile(
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Mocked Google Calendar lifecycle: create -> update -> reconcile -> disable deletes event."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    token_path = tmp_path / "gcal_token.json"
    token_path.write_text(json.dumps({"calendar_id": "cal_orbit"}), encoding="utf-8")
    monkeypatch.setenv("GCAL_TOKEN_PATH", str(token_path))

    fake_service = _FakeCalendarService()
    monkeypatch.setattr(gcal_sync, "_build_service", lambda: (fake_service, "cal_orbit"))

    # Create habit with sync enabled -> creates event evt_1
    created = client.post(
        "/api/habits",
        params={"today": "2026-12-25"},
        json={
            "name": "Deep Work",
            "emoji": "🧠",
            "sync_to_calendar": True,
            "reminder_time": "09:00",
            "duration_minutes": 60,
            "reminder_minutes_before": 5,
        },
    )
    assert created.status_code == 201
    habit = created.json()
    hid = habit["id"]
    assert habit["gcal_event_id"] == "evt_1"
    assert "evt_1" in fake_service.events_resource.events

    # Status shows synced_count == 1
    st = client.get("/api/gcal/status").json()
    assert st["synced_count"] == 1

    # Update reminder_time -> updates evt_1 in place
    updated = client.patch(
        f"/api/habits/{hid}",
        params={"today": "2026-12-25"},
        json={"reminder_time": "10:00"},
    )
    assert updated.status_code == 200
    assert updated.json()["gcal_event_id"] == "evt_1"
    assert fake_service.events_resource.events["evt_1"]["start"]["dateTime"] == "2026-12-25T10:00:00"

    # Manual reconcile updates existing event
    sync_resp = client.post("/api/gcal/sync", params={"today": "2026-12-25"})
    assert sync_resp.status_code == 200
    assert sync_resp.json() == {
        "created": 0,
        "updated": 1,
        "deleted": 0,
        "errors": 0,
        "last_error": None,
    }

    # Disable sync -> deletes event and clears gcal_event_id
    disabled = client.patch(
        f"/api/habits/{hid}",
        params={"today": "2026-12-25"},
        json={"sync_to_calendar": False},
    )
    assert disabled.status_code == 200
    assert disabled.json()["sync_to_calendar"] is False
    assert disabled.json()["gcal_event_id"] is None
    assert "evt_1" not in fake_service.events_resource.events

    # Deleting an already-gone event (410) succeeds cleanly
    assert gcal_sync.delete_habit_event("evt_missing") is True


def test_archive_while_connected_deletes_event_and_clears_id(
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Archiving a synced habit while connected deletes its remote event and clears gcal_event_id."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    token_path = tmp_path / "gcal_token.json"
    token_path.write_text(json.dumps({"calendar_id": "cal_orbit"}), encoding="utf-8")
    monkeypatch.setenv("GCAL_TOKEN_PATH", str(token_path))

    fake_service = _FakeCalendarService()
    monkeypatch.setattr(gcal_sync, "_build_service", lambda: (fake_service, "cal_orbit"))

    created = client.post(
        "/api/habits",
        params={"today": "2026-12-25"},
        json={
            "name": "Morning Run",
            "sync_to_calendar": True,
            "reminder_time": "07:00",
        },
    )
    assert created.status_code == 201
    hid = created.json()["id"]
    assert created.json()["gcal_event_id"] == "evt_1"
    assert "evt_1" in fake_service.events_resource.events

    archived = client.delete(f"/api/habits/{hid}")
    assert archived.status_code == 200
    assert archived.json() == {"archived": True, "id": hid}
    assert "evt_1" not in fake_service.events_resource.events
    assert any(
        action == "delete" and payload["eventId"] == "evt_1"
        for action, payload in fake_service.events_resource.calls
    )

    archived_list = client.get("/api/habits", params={"archived_only": True}).json()
    matched = [h for h in archived_list if h["id"] == hid]
    assert len(matched) == 1
    assert matched[0]["gcal_event_id"] is None


def test_permanent_delete_while_connected_deletes_event_and_row(
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Permanent delete while connected calls remote delete best-effort and removes the habit row."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    token_path = tmp_path / "gcal_token.json"
    token_path.write_text(json.dumps({"calendar_id": "cal_orbit"}), encoding="utf-8")
    monkeypatch.setenv("GCAL_TOKEN_PATH", str(token_path))

    fake_service = _FakeCalendarService()
    monkeypatch.setattr(gcal_sync, "_build_service", lambda: (fake_service, "cal_orbit"))

    created = client.post(
        "/api/habits",
        params={"today": "2026-12-25"},
        json={
            "name": "Evening Stretch",
            "sync_to_calendar": True,
            "reminder_time": "20:00",
        },
    )
    assert created.status_code == 201
    hid = created.json()["id"]
    assert created.json()["gcal_event_id"] == "evt_1"
    assert "evt_1" in fake_service.events_resource.events

    deleted = client.delete(f"/api/habits/{hid}", params={"permanent": True})
    assert deleted.status_code == 200
    assert deleted.json() == {"deleted": True, "id": hid}
    assert "evt_1" not in fake_service.events_resource.events
    assert any(
        action == "delete" and payload["eventId"] == "evt_1"
        for action, payload in fake_service.events_resource.calls
    )

    all_habits = client.get("/api/habits", params={"include_archived": True}).json()
    assert all(h["id"] != hid for h in all_habits)


def test_unsync_while_disconnected_retains_gcal_event_id(
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Disabling sync when delete_habit_event returns False retains gcal_event_id."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    token_path = tmp_path / "gcal_token.json"
    token_path.write_text(json.dumps({"calendar_id": "cal_orbit"}), encoding="utf-8")
    monkeypatch.setenv("GCAL_TOKEN_PATH", str(token_path))

    fake_service = _FakeCalendarService()
    monkeypatch.setattr(gcal_sync, "_build_service", lambda: (fake_service, "cal_orbit"))

    created = client.post(
        "/api/habits",
        params={"today": "2026-12-25"},
        json={
            "name": "Journal",
            "sync_to_calendar": True,
            "reminder_time": "21:30",
        },
    )
    assert created.status_code == 201
    hid = created.json()["id"]
    assert created.json()["gcal_event_id"] == "evt_1"

    # Simulate disconnect so delete_habit_event returns False
    monkeypatch.setattr(gcal_sync, "_build_service", lambda: None)

    updated = client.patch(
        f"/api/habits/{hid}",
        params={"today": "2026-12-25"},
        json={"sync_to_calendar": False},
    )
    assert updated.status_code == 200
    assert updated.json()["sync_to_calendar"] is False
    assert updated.json()["gcal_event_id"] == "evt_1"
    assert "evt_1" in fake_service.events_resource.events


def test_archive_while_disconnected_then_reconnect_sync_deletes_event(
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Archiving while disconnected keeps gcal_event_id; reconnecting and syncing deletes it."""
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    token_path = tmp_path / "gcal_token.json"
    token_path.write_text(json.dumps({"calendar_id": "cal_orbit"}), encoding="utf-8")
    monkeypatch.setenv("GCAL_TOKEN_PATH", str(token_path))

    fake_service = _FakeCalendarService()
    monkeypatch.setattr(gcal_sync, "_build_service", lambda: (fake_service, "cal_orbit"))

    created = client.post(
        "/api/habits",
        params={"today": "2026-12-25"},
        json={
            "name": "Meditate",
            "sync_to_calendar": True,
            "reminder_time": "06:45",
        },
    )
    assert created.status_code == 201
    hid = created.json()["id"]
    assert created.json()["gcal_event_id"] == "evt_1"
    assert "evt_1" in fake_service.events_resource.events

    # Disconnect and archive -> gcal_event_id is preserved
    monkeypatch.setattr(gcal_sync, "_build_service", lambda: None)
    archived = client.delete(f"/api/habits/{hid}")
    assert archived.status_code == 200
    assert archived.json() == {"archived": True, "id": hid}

    archived_before = client.get("/api/habits", params={"archived_only": True}).json()
    matched_before = [h for h in archived_before if h["id"] == hid]
    assert len(matched_before) == 1
    assert matched_before[0]["gcal_event_id"] == "evt_1"
    assert "evt_1" in fake_service.events_resource.events

    # Reconnect and run manual sync -> deletes evt_1, clears id, never recreates
    insert_count_before = sum(
        1 for action, _ in fake_service.events_resource.calls if action == "insert"
    )
    monkeypatch.setattr(gcal_sync, "_build_service", lambda: (fake_service, "cal_orbit"))

    sync_resp = client.post("/api/gcal/sync", params={"today": "2026-12-25"})
    assert sync_resp.status_code == 200
    assert sync_resp.json() == {
        "created": 0,
        "updated": 0,
        "deleted": 1,
        "errors": 0,
        "last_error": None,
    }
    assert "evt_1" not in fake_service.events_resource.events
    insert_count_after = sum(
        1 for action, _ in fake_service.events_resource.calls if action == "insert"
    )
    assert insert_count_after == insert_count_before

    archived_after = client.get("/api/habits", params={"archived_only": True}).json()
    matched_after = [h for h in archived_after if h["id"] == hid]
    assert len(matched_after) == 1
    assert matched_after[0]["gcal_event_id"] is None


@pytest.mark.parametrize("status_code", [404, 410])
def test_delete_habit_event_404_and_410_idempotency(
    monkeypatch: pytest.MonkeyPatch,
    status_code: int,
) -> None:
    """delete_habit_event treats HTTP 404 and 410 as success and clears _last_error."""

    class _StatusErrorEvents:
        def delete(self, calendarId: str, eventId: str):
            def _raise(_self):
                raise _FakeHttpError(status_code, f"HTTP {status_code}")

            return type("Req", (), {"execute": _raise})()

    class _StatusErrorService:
        def events(self) -> _StatusErrorEvents:
            return _StatusErrorEvents()

    monkeypatch.setattr(
        gcal_sync, "_build_service", lambda: (_StatusErrorService(), "cal_orbit")
    )
    gcal_sync._set_last_error("stale error before delete")

    assert gcal_sync.delete_habit_event("evt_missing") is True
    assert gcal_sync.get_last_error() is None


def test_widget_habit_item_locked_to_13_keys() -> None:
    """WidgetHabitItem must remain strictly locked at 13 top-level keys."""
    assert len(WidgetHabitItem.model_fields) == 13
