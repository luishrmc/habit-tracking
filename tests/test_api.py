"""Integration tests for habit CRUD, daily log toggles, stats, and seeding."""

from __future__ import annotations

from datetime import date

from fastapi.testclient import TestClient

from backend.database import get_connection
from backend.seed import seed_database


def test_health_and_frontend_mount(client: TestClient) -> None:
    """Health endpoint and static dashboard root both respond with 200."""
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}

    root = client.get("/")
    assert root.status_code == 200
    assert "Orbit" in root.text


def test_habit_create_list_and_soft_archive(client: TestClient) -> None:
    """Creating, listing, and soft-archiving a habit works as expected."""
    create_resp = client.post(
        "/api/habits",
        json={
            "name": "Drink 2L Water",
            "category": "Health",
            "emoji": "💧",
            "color": "sky",
            "target_per_week": 7,
        },
    )
    assert create_resp.status_code == 201
    habit = create_resp.json()
    habit_id = habit["id"]
    assert habit["name"] == "Drink 2L Water"
    assert habit["archived_at"] is None

    list_resp = client.get("/api/habits", params={"today": "2026-11-27"})
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    del_resp = client.delete(f"/api/habits/{habit_id}")
    assert del_resp.status_code == 200
    assert del_resp.json() == {"archived": True, "id": habit_id}

    # Archived habits are excluded from active list and cannot be archived twice.
    assert client.get("/api/habits", params={"today": "2026-11-27"}).json() == []
    assert client.delete(f"/api/habits/{habit_id}").status_code == 404


def test_log_toggle_idempotency_and_future_rejection(client: TestClient) -> None:
    """Toggling logs adds/removes completions and rejects future dates."""
    habit_id = client.post("/api/habits", json={"name": "Read 20 Pages"}).json()["id"]

    # Toggle on
    on_resp = client.post(
        "/api/logs",
        json={"habit_id": habit_id, "completed_date": "2026-11-27", "today": "2026-11-27"},
    )
    assert on_resp.status_code == 200
    assert on_resp.json()["completed"] is True

    # Toggle off
    off_resp = client.post(
        "/api/logs",
        json={"habit_id": habit_id, "completed_date": "2026-11-27", "today": "2026-11-27"},
    )
    assert off_resp.status_code == 200
    assert off_resp.json()["completed"] is False

    # Future date rejected
    future_resp = client.post(
        "/api/logs",
        json={"habit_id": habit_id, "completed_date": "2026-11-28", "today": "2026-11-27"},
    )
    assert future_resp.status_code == 400


def test_complete_all_today_and_weekly_stats(client: TestClient) -> None:
    """Completing all habits updates KPIs and 7-day Monday-Sunday rates."""
    h1 = client.post("/api/habits", json={"name": "Run", "category": "Health"}).json()["id"]
    h2 = client.post("/api/habits", json={"name": "Meditate", "category": "Mindset"}).json()["id"]

    # Log h1 on Thursday 2026-11-26
    client.post(
        "/api/logs",
        json={"habit_id": h1, "completed_date": "2026-11-26", "today": "2026-11-27"},
    )

    # Complete all on Friday 2026-11-27
    bulk = client.post("/api/logs/complete-all", json={"today": "2026-11-27"})
    assert bulk.status_code == 200
    assert bulk.json()["added_count"] == 2

    stats = client.get("/api/stats", params={"today": "2026-11-27", "week_offset": 0}).json()
    assert stats["week_start"] == "2026-11-23"
    assert stats["week_end"] == "2026-11-29"
    assert stats["today_completed"] == 2
    assert stats["today_total"] == 2
    assert stats["today_pct"] == 100
    assert stats["perfect_days"] == 1
    assert stats["top_active_streak"] == 2
    assert len(stats["daily_rates"]) == 7

    # Thursday (index 3) should be 50%, Friday (index 4) 100%
    assert stats["daily_rates"][3]["rate"] == 50
    assert stats["daily_rates"][4]["rate"] == 100
    assert {item["id"] for item in stats["habit_streaks"]} == {h1, h2}


def test_seed_database_is_idempotent(client: TestClient) -> None:
    """seed_database skips when data exists unless force=True."""
    conn = get_connection()
    try:
        first = seed_database(conn, reference_date=date(2026, 11, 27))
        assert first == 6
        second = seed_database(conn, reference_date=date(2026, 11, 27))
        assert second == 0
        forced = seed_database(conn, force=True, reference_date=date(2026, 11, 27))
        assert forced == 6
    finally:
        conn.close()


def test_habit_update_preserves_streaks_and_rejects_blank(client: TestClient) -> None:
    """PATCH /api/habits/{id} updates fields while preserving completion history."""
    hid = client.post("/api/habits", json={"name": "Old Name", "target_per_week": 5}).json()["id"]
    client.post(
        "/api/logs",
        json={"habit_id": hid, "completed_date": "2026-11-27", "today": "2026-11-27"},
    )

    patch_resp = client.patch(
        f"/api/habits/{hid}",
        params={"today": "2026-11-27"},
        json={"name": "New Name", "category": "Growth", "target_per_week": 6, "color": "emerald"},
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()
    assert updated["name"] == "New Name"
    assert updated["category"] == "Growth"
    assert updated["target_per_week"] == 6
    assert updated["color"] == "emerald"
    assert updated["current_streak"] == 1
    assert updated["completed_dates"] == ["2026-11-27"]

    assert client.patch(f"/api/habits/{hid}", json={"name": "   "}).status_code == 422
    assert client.patch("/api/habits/9999", json={"name": "Missing"}).status_code == 404


def test_archive_restore_and_permanent_delete(client: TestClient) -> None:
    """Archived habits can be listed, restored with logs, or permanently deleted."""
    hid = client.post("/api/habits", json={"name": "Journal"}).json()["id"]
    client.post(
        "/api/logs",
        json={"habit_id": hid, "completed_date": "2026-11-27", "today": "2026-11-27"},
    )

    assert client.delete(f"/api/habits/{hid}").status_code == 200
    assert client.get("/api/habits", params={"today": "2026-11-27"}).json() == []

    archived = client.get("/api/habits", params={"today": "2026-11-27", "archived_only": True}).json()
    assert len(archived) == 1
    assert archived[0]["id"] == hid

    restored = client.post(f"/api/habits/{hid}/restore", params={"today": "2026-11-27"})
    assert restored.status_code == 200
    assert restored.json()["archived_at"] is None
    assert restored.json()["current_streak"] == 1

    # Permanent delete removes habit and cascades completions.
    perm = client.delete(f"/api/habits/{hid}", params={"permanent": True})
    assert perm.status_code == 200
    assert perm.json() == {"deleted": True, "id": hid}
    assert client.get("/api/habits", params={"include_archived": True}).json() == []
    conn = get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM completions WHERE habit_id = ?", (hid,)).fetchone()[0] == 0
    finally:
        conn.close()


def test_export_backup_returns_json_attachment(client: TestClient) -> None:
    """GET /api/export returns habits and completions as a downloadable JSON payload."""
    hid = client.post("/api/habits", json={"name": "Walk"}).json()["id"]
    client.post(
        "/api/logs",
        json={"habit_id": hid, "completed_date": "2026-11-27", "today": "2026-11-27"},
    )

    resp = client.get("/api/export")
    assert resp.status_code == 200
    assert "attachment; filename=\"orbit-habits-backup-" in resp.headers.get("content-disposition", "")
    data = resp.json()
    assert len(data["habits"]) == 1
    assert len(data["completions"]) == 1
    assert data["habits"][0]["name"] == "Walk"
