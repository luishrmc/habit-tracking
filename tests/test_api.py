"""Integration tests for habit CRUD, daily log toggles, stats, and seeding."""

from __future__ import annotations

from datetime import date
from pathlib import Path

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


def test_monthly_view_stats_and_category_filter(client: TestClient) -> None:
    """Monthly period returns calendar-month completions, prorated targets, and elapsed-day averages."""
    h1 = client.post(
        "/api/habits",
        json={"name": "Run", "category": "Health", "target_per_week": 7},
    ).json()["id"]
    h2 = client.post(
        "/api/habits",
        json={"name": "Read", "category": "Growth", "target_per_week": 3},
    ).json()["id"]

    # Log both on 2026-11-01, only h1 on 2026-11-02, and h2 in October.
    for hid, day in [(h1, "2026-11-01"), (h2, "2026-11-01"), (h1, "2026-11-02"), (h2, "2026-10-15")]:
        assert (
            client.post(
                "/api/logs",
                json={"habit_id": hid, "completed_date": day, "today": "2026-11-03"},
            ).status_code
            == 200
        )

    # Current month (Nov 2026, today=2026-11-03 -> 3 elapsed days, 27 future days)
    habits_nov = client.get(
        "/api/habits",
        params={"today": "2026-11-03", "period": "month", "month_offset": 0, "category": "Health"},
    ).json()
    assert len(habits_nov) == 1
    assert habits_nov[0]["completed_dates"] == ["2026-11-01", "2026-11-02"]

    stats_nov = client.get(
        "/api/stats",
        params={"today": "2026-11-03", "period": "month", "month_offset": 0, "category": "Health"},
    ).json()
    assert stats_nov["period"] == "month"
    assert stats_nov["week_start"] == "2026-11-01"
    assert stats_nov["week_end"] == "2026-11-30"
    assert len(stats_nov["daily_rates"]) == 30
    assert stats_nov["daily_rates"][0]["day_label"] == "1"
    # Health has 1 habit; Nov 1 & 2 are 100%, Nov 3 is 0%, Nov 4..30 are future (excluded from avg)
    assert stats_nov["perfect_days"] == 2
    assert stats_nov["daily_avg_pct"] == 67
    # Global prorated target: 30 (7/wk) + 13 (3/wk) = 43; 3 checks in Nov
    assert stats_nov["weekly_target_total"] == 43
    assert stats_nov["weekly_checks"] == 3

    # Previous month (Oct 2026 -> 31 days)
    habits_oct = client.get(
        "/api/habits",
        params={"today": "2026-11-03", "period": "month", "month_offset": -1},
    ).json()
    oct_by_id = {h["id"]: h for h in habits_oct}
    assert oct_by_id[h1]["completed_dates"] == []
    assert oct_by_id[h2]["completed_dates"] == ["2026-10-15"]


def test_week_turn_rollover_starts_empty(client: TestClient) -> None:
    """When a new Monday week begins, the current week pane has no pre-marked completions."""
    hid = client.post("/api/habits", json={"name": "Hydrate"}).json()["id"]
    client.post(
        "/api/logs",
        json={"habit_id": hid, "completed_date": "2026-11-28", "today": "2026-11-28"},
    )

    # Next Monday (2026-11-30): current week (offset=0) is empty, previous week (offset=-1) retains log.
    new_week = client.get("/api/habits", params={"today": "2026-11-30", "week_offset": 0}).json()
    assert new_week[0]["completed_dates"] == []

    prev_week = client.get("/api/habits", params={"today": "2026-11-30", "week_offset": -1}).json()
    assert prev_week[0]["completed_dates"] == ["2026-11-28"]

    new_stats = client.get("/api/stats", params={"today": "2026-11-30", "week_offset": 0}).json()
    assert new_stats["week_start"] == "2026-11-30"
    assert new_stats["weekly_checks"] == 0


def test_limit_habit_usage_sync_cors_and_breach(client: TestClient) -> None:
    """Time-limit habits sync domain deltas, enforce CORS, and detect breaches."""
    # Limit habit requires max_minutes_per_day and tracked_domains.
    bad = client.post("/api/habits", json={"name": "Bad Limit", "habit_type": "limit"})
    assert bad.status_code == 422

    created = client.post(
        "/api/habits",
        json={
            "name": "Limit YouTube",
            "category": "Growth",
            "habit_type": "limit",
            "max_minutes_per_day": 30,
            "tracked_domains": ["https://www.youtube.com/"],
        },
    )
    assert created.status_code == 201
    habit = created.json()
    hid = habit["id"]
    assert habit["habit_type"] == "limit"
    assert habit["tracked_domains"] == ["youtube.com"]

    # Manual /api/logs toggle is rejected for limit habits.
    manual = client.post(
        "/api/logs",
        json={"habit_id": hid, "completed_date": "2026-11-28", "today": "2026-11-28"},
    )
    assert manual.status_code == 400

    # Legacy chrome-extension:// origins are rejected by default CORS policy.
    cors = client.options(
        "/api/usage/sync",
        headers={
            "Origin": "chrome-extension://abcdefghijklmnop",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert cors.headers.get("access-control-allow-origin") is None

    # Tracked domains endpoint lists the active limit habit.
    tracked = client.get("/api/usage/tracked-domains", params={"today": "2026-11-28"}).json()
    assert len(tracked) == 1
    assert tracked[0]["tracked_domains"] == ["youtube.com"]

    # Incremental syncs accumulate seconds (including subdomain m.youtube.com).
    s1 = client.post(
        "/api/usage/sync",
        json={
            "today": "2026-11-28",
            "entries": [{"date": "2026-11-28", "domain": "m.youtube.com", "delta_seconds": 1200}],
        },
    )
    assert s1.status_code == 200
    assert s1.json()["habits"][0]["today_usage_seconds"] == 1200
    assert s1.json()["habits"][0]["exceeded"] is False

    s2 = client.post(
        "/api/usage/sync",
        json={
            "today": "2026-11-28",
            "entries": [{"date": "2026-11-28", "domain": "youtube.com", "delta_seconds": 700}],
        },
    )
    assert s2.status_code == 200
    assert s2.json()["habits"][0]["today_usage_seconds"] == 1900
    assert s2.json()["habits"][0]["exceeded"] is True

    # Future usage sync is rejected with HTTP 400.
    future = client.post(
        "/api/usage/sync",
        json={
            "today": "2026-11-28",
            "entries": [{"date": "2026-11-29", "domain": "youtube.com", "delta_seconds": 60}],
        },
    )
    assert future.status_code == 400


def test_limit_unit_hours_and_usage_history(client: TestClient) -> None:
    """Limit habits preserve hours unit and expose weekly/monthly time-evolution history."""
    created = client.post(
        "/api/habits",
        json={
            "name": "Gaming Cap",
            "category": "Mindset",
            "habit_type": "limit",
            "max_minutes_per_day": 90,
            "limit_unit": "hours",
            "tracked_domains": ["twitch.tv"],
        },
    )
    assert created.status_code == 201
    habit = created.json()
    assert habit["limit_unit"] == "hours"
    assert habit["max_minutes_per_day"] == 90

    client.post(
        "/api/usage/sync",
        json={
            "today": "2026-11-28",
            "entries": [{"date": "2026-11-28", "domain": "twitch.tv", "delta_seconds": 5400}],
        },
    )

    week_hist = client.get(
        "/api/usage/history",
        params={"habit_id": habit["id"], "today": "2026-11-28", "period": "week"},
    ).json()
    assert week_hist["limit_unit"] == "hours"
    assert len(week_hist["points"]) == 7
    sat = next(p for p in week_hist["points"] if p["date"] == "2026-11-28")
    assert sat["minutes_spent"] == 90.0
    assert sat["exceeded"] is False

    month_hist = client.get(
        "/api/usage/history",
        params={"habit_id": habit["id"], "today": "2026-11-28", "period": "month"},
    ).json()
    assert len(month_hist["points"]) == 30


def test_custom_categories_max_five_limit(client: TestClient) -> None:
    """Categories start with 3 defaults and reject creation beyond 5 total."""
    initial = client.get("/api/categories").json()
    assert len(initial) == 3

    assert client.post("/api/categories", json={"name": "Finance"}).status_code == 201
    assert client.post("/api/categories", json={"name": "Social"}).status_code == 201

    # 6th category is rejected with HTTP 400.
    sixth = client.post("/api/categories", json={"name": "Extra"})
    assert sixth.status_code == 400
    assert "Maximum of 5" in sixth.json()["detail"]


def test_delete_category_reassigns_habits_and_blocks_last(client: TestClient) -> None:
    """Deleting a category reassigns active and archived habits and blocks deleting the last one."""
    created = client.post("/api/categories", json={"name": "Finance"})
    assert created.status_code == 201
    finance_id = created.json()["id"]

    active_id = client.post(
        "/api/habits", json={"name": "Track Budget", "category": "Finance"}
    ).json()["id"]
    archived_id = client.post(
        "/api/habits", json={"name": "Old Tax Note", "category": "Finance"}
    ).json()["id"]
    assert client.delete(f"/api/habits/{archived_id}").status_code == 200

    del_resp = client.delete(f"/api/categories/{finance_id}")
    assert del_resp.status_code == 200
    payload = del_resp.json()
    assert payload["deleted_id"] == finance_id
    assert payload["name"] == "Finance"
    assert payload["reassigned_count"] == 2
    reassigned_to = payload["reassigned_to"]
    assert reassigned_to != "Finance"

    all_habits = client.get("/api/habits", params={"include_archived": True}).json()
    by_id = {h["id"]: h for h in all_habits}
    assert set(by_id.keys()) == {active_id, archived_id}
    assert by_id[active_id]["category"] == reassigned_to
    assert by_id[archived_id]["category"] == reassigned_to
    assert by_id[archived_id]["archived_at"] is not None

    assert client.delete("/api/categories/999999").status_code == 404

    remaining = client.get("/api/categories").json()
    for cat in remaining[:-1]:
        assert client.delete(f"/api/categories/{cat['id']}").status_code == 200

    last_cat = remaining[-1]
    last_resp = client.delete(f"/api/categories/{last_cat['id']}")
    assert last_resp.status_code == 400
    assert "last remaining" in last_resp.json()["detail"].lower()


def test_focus_timer_strict_completion_and_hours_unit(client: TestClient) -> None:
    """Focus timer habits stay incomplete on partial progress and complete at 100%."""
    bad = client.post("/api/habits", json={"name": "No Target", "habit_type": "focus_timer"})
    assert bad.status_code == 422

    created = client.post(
        "/api/habits",
        json={
            "name": "Deep Work",
            "category": "Growth",
            "habit_type": "focus_timer",
            "target_minutes_per_day": 60,
            "limit_unit": "hours",
            "pomodoro_focus_minutes": 25,
            "pomodoro_break_minutes": 5,
        },
    )
    assert created.status_code == 201
    habit = created.json()
    hid = habit["id"]
    assert habit["habit_type"] == "focus_timer"
    assert habit["target_minutes_per_day"] == 60
    assert habit["limit_unit"] == "hours"

    # Manual /api/logs toggle is rejected for focus_timer habits.
    assert (
        client.post(
            "/api/logs",
            json={"habit_id": hid, "completed_date": "2026-11-28", "today": "2026-11-28"},
        ).status_code
        == 400
    )

    # Partial sync (30m / 60m) leaves habit incomplete on panel & stats.
    p1 = client.post(
        "/api/focus/sync",
        json={"habit_id": hid, "date": "2026-11-28", "delta_seconds": 1800, "today": "2026-11-28"},
    )
    assert p1.status_code == 200
    assert p1.json()["completed"] is False

    habits_partial = client.get("/api/habits", params={"today": "2026-11-28"}).json()
    assert habits_partial[0]["today_focus_seconds"] == 1800
    assert habits_partial[0]["completed_dates"] == []
    assert habits_partial[0]["current_streak"] == 0

    stats_partial = client.get("/api/stats", params={"today": "2026-11-28"}).json()
    assert stats_partial["today_completed"] == 0

    # Remaining 30m reaches 100% -> marked complete & credits streak.
    p2 = client.post(
        "/api/focus/sync",
        json={"habit_id": hid, "date": "2026-11-28", "delta_seconds": 1800, "today": "2026-11-28"},
    )
    assert p2.status_code == 200
    assert p2.json()["completed"] is True
    assert p2.json()["seconds_spent"] == 3600

    habits_done = client.get("/api/habits", params={"today": "2026-11-28"}).json()
    assert habits_done[0]["completed_dates"] == ["2026-11-28"]
    assert habits_done[0]["current_streak"] == 1

    stats_done = client.get("/api/stats", params={"today": "2026-11-28"}).json()
    assert stats_done["today_completed"] == 1

    # Future focus sync is rejected with HTTP 400.
    assert (
        client.post(
            "/api/focus/sync",
            json={"habit_id": hid, "date": "2026-11-29", "delta_seconds": 60, "today": "2026-11-28"},
        ).status_code
        == 400
    )

    # Time Tracking Evolution API supports focus_timer across week and month periods.
    week_hist = client.get(
        "/api/usage/history",
        params={"habit_id": hid, "today": "2026-11-28", "period": "week"},
    ).json()
    assert week_hist["habit_type"] == "focus_timer"
    assert week_hist["limit_unit"] == "hours"
    assert week_hist["target_minutes_per_day"] == 60
    assert len(week_hist["points"]) == 7
    sat = next(p for p in week_hist["points"] if p["date"] == "2026-11-28")
    assert sat["minutes_spent"] == 60.0
    assert sat["met_target"] is True
    assert sat["exceeded"] is False
    mon = next(p for p in week_hist["points"] if p["date"] == "2026-11-23")
    assert mon["met_target"] is False

    month_hist = client.get(
        "/api/usage/history",
        params={"habit_id": hid, "today": "2026-11-28", "period": "month"},
    ).json()
    assert month_hist["habit_type"] == "focus_timer"
    assert len(month_hist["points"]) == 30


def test_shared_pomodoro_state_lifecycle_and_cors(client: TestClient, monkeypatch) -> None:
    """Shared Pomodoro API supports start, pause, reset, phase rollover completion, and .localhost CORS."""
    cors = client.options(
        "/api/pomodoro/state",
        headers={
            "Origin": "http://habit-orbit.localhost:8000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert cors.status_code == 200
    assert cors.headers.get("access-control-allow-origin") == "http://habit-orbit.localhost:8000"

    created = client.post(
        "/api/habits",
        json={
            "name": "Read Pages",
            "category": "Growth",
            "habit_type": "focus_timer",
            "target_minutes_per_day": 5,
            "pomodoro_focus_minutes": 25,
            "pomodoro_break_minutes": 5,
        },
    )
    assert created.status_code == 201
    hid = created.json()["id"]

    now_sec = [1_700_000_000.0]
    monkeypatch.setattr("backend.main.time.time", lambda: now_sec[0])

    # Initial state is idle with 5m (300s) block capped to daily target.
    state0 = client.get("/api/pomodoro/state", params={"today": "2026-11-28"}).json()
    assert state0["status"] == "idle"
    assert state0["phase"] == "focus"
    assert state0["habit_id"] == hid
    assert state0["remaining_seconds"] == 300

    # Start timer.
    started = client.post("/api/pomodoro/start", json={"habit_id": hid, "today": "2026-11-28"}).json()
    assert started["status"] == "running"
    assert started["remaining_seconds"] == 300

    # Advance 60s and pause -> credits 60s to focus_logs.
    now_sec[0] += 60.0
    paused = client.post("/api/pomodoro/pause", json={"today": "2026-11-28"}).json()
    assert paused["status"] == "paused"
    assert paused["remaining_seconds"] == 240
    assert paused["today_focus_seconds"] == 60
    assert paused["completed"] is False

    # Resume and advance past remaining 240s -> completes focus block, transitions to idle break, marks habit done.
    resumed = client.post("/api/pomodoro/start", json={"habit_id": hid, "today": "2026-11-28"}).json()
    assert resumed["status"] == "running"
    now_sec[0] += 245.0
    rolled = client.get("/api/pomodoro/state", params={"today": "2026-11-28"}).json()
    assert rolled["phase"] == "break"
    assert rolled["status"] == "idle"
    assert rolled["target_end_ts"] is None
    assert rolled["remaining_seconds"] == 300
    assert rolled["block_duration_seconds"] == 300
    assert rolled["today_focus_seconds"] == 300
    assert rolled["completed"] is True

    # Advancing time while idle does NOT auto-start or complete Break.
    now_sec[0] += 120.0
    still_idle = client.get("/api/pomodoro/state", params={"today": "2026-11-28"}).json()
    assert still_idle["phase"] == "break"
    assert still_idle["status"] == "idle"
    assert still_idle["remaining_seconds"] == 300

    # Explicit POST /api/pomodoro/start starts the pending Break phase.
    break_started = client.post("/api/pomodoro/start", json={"habit_id": hid, "today": "2026-11-28"}).json()
    assert break_started["phase"] == "break"
    assert break_started["status"] == "running"
    assert break_started["remaining_seconds"] == 300

    # Advancing past Break duration transitions back to idle Focus.
    now_sec[0] += 305.0
    break_done = client.get("/api/pomodoro/state", params={"today": "2026-11-28"}).json()
    assert break_done["phase"] == "focus"
    assert break_done["status"] == "idle"
    assert break_done["target_end_ts"] is None

    habits_done = client.get("/api/habits", params={"today": "2026-11-28"}).json()
    assert habits_done[0]["completed_dates"] == ["2026-11-28"]

    # Reset returns to idle focus block.
    reset = client.post("/api/pomodoro/reset", json={"habit_id": hid, "today": "2026-11-28"}).json()
    assert reset["status"] == "idle"
    assert reset["phase"] == "focus"


def test_companion_widget_and_combined_payloads(client):
    """Verify combined focus_timer + limit payloads in /api/habits and /api/pomodoro/state."""
    focus_res = client.post(
        "/api/habits",
        json={
            "name": "Deep Work",
            "category": "Growth",
            "habit_type": "focus_timer",
            "target_minutes_per_day": 45,
            "pomodoro_focus_minutes": 25,
            "pomodoro_break_minutes": 5,
        },
    )
    assert focus_res.status_code == 201
    focus_id = focus_res.json()["id"]

    limit_res = client.post(
        "/api/habits",
        json={
            "name": "YouTube Cap",
            "category": "Focus",
            "habit_type": "limit",
            "max_minutes_per_day": 30,
            "limit_unit": "minutes",
            "tracked_domains": ["youtube.com"],
        },
    )
    assert limit_res.status_code == 201
    limit_id = limit_res.json()["id"]

    habits_resp = client.get("/api/habits", params={"today": "2026-11-28"})
    assert habits_resp.status_code == 200
    by_id = {h["id"]: h for h in habits_resp.json()}
    assert by_id[focus_id]["habit_type"] == "focus_timer"
    assert by_id[focus_id]["target_minutes_per_day"] == 45
    assert "today_focus_seconds" in by_id[focus_id]
    assert by_id[limit_id]["habit_type"] == "limit"
    assert by_id[limit_id]["max_minutes_per_day"] == 30
    assert by_id[limit_id]["tracked_domains"] == ["youtube.com"]
    assert "today_usage_seconds" in by_id[limit_id]

    pomo_resp = client.get("/api/pomodoro/state", params={"today": "2026-11-28"})
    assert pomo_resp.status_code == 200
    pomo = pomo_resp.json()
    assert pomo["habit_id"] == focus_id
    assert pomo["status"] == "idle"
    assert pomo["phase"] == "focus"
    assert any(h["id"] == focus_id for h in pomo["focus_habits"])


def test_habit_target_history_snapshots_and_backfill(client: TestClient) -> None:
    """Target changes record dated snapshots and preserve historical thresholds in /api/usage/history."""
    from backend.database import get_connection, init_db

    # 1. Limit habit: 30m on Mon 2026-11-23 -> updated to 60m on Thu 2026-11-26
    limit_res = client.post(
        "/api/habits",
        params={"today": "2026-11-23"},
        json={
            "name": "Social Cap",
            "category": "Mindset",
            "habit_type": "limit",
            "max_minutes_per_day": 30,
            "limit_unit": "minutes",
            "tracked_domains": ["x.com"],
        },
    )
    assert limit_res.status_code == 201
    limit_id = limit_res.json()["id"]

    client.post(
        "/api/usage/sync",
        json={
            "today": "2026-11-28",
            "entries": [
                {"date": "2026-11-24", "domain": "x.com", "delta_seconds": 40 * 60},
                {"date": "2026-11-27", "domain": "x.com", "delta_seconds": 45 * 60},
            ],
        },
    )

    patch_limit = client.patch(
        f"/api/habits/{limit_id}",
        params={"today": "2026-11-26"},
        json={"max_minutes_per_day": 60},
    )
    assert patch_limit.status_code == 200

    limit_hist = client.get(
        "/api/usage/history",
        params={"habit_id": limit_id, "today": "2026-11-28", "period": "week"},
    ).json()
    assert limit_hist["target_minutes"] == [30, 30, 30, 60, 60, 60, 60]
    by_date = {p["date"]: p for p in limit_hist["points"]}
    assert by_date["2026-11-24"]["target_minutes"] == 30
    assert by_date["2026-11-24"]["exceeded"] is True
    assert by_date["2026-11-27"]["target_minutes"] == 60
    assert by_date["2026-11-27"]["exceeded"] is False

    # 2. Focus timer habit: 25m on Mon 2026-11-23 -> updated to 60m on Thu 2026-11-26
    focus_res = client.post(
        "/api/habits",
        params={"today": "2026-11-23"},
        json={
            "name": "Reading",
            "category": "Growth",
            "habit_type": "focus_timer",
            "target_minutes_per_day": 25,
        },
    )
    assert focus_res.status_code == 201
    focus_id = focus_res.json()["id"]

    client.post(
        "/api/focus/sync",
        json={"habit_id": focus_id, "date": "2026-11-24", "delta_seconds": 30 * 60, "today": "2026-11-28"},
    )
    client.post(
        "/api/focus/sync",
        json={"habit_id": focus_id, "date": "2026-11-27", "delta_seconds": 45 * 60, "today": "2026-11-28"},
    )
    patch_focus = client.patch(
        f"/api/habits/{focus_id}",
        params={"today": "2026-11-26"},
        json={"target_minutes_per_day": 60},
    )
    assert patch_focus.status_code == 200

    focus_hist = client.get(
        "/api/usage/history",
        params={"habit_id": focus_id, "today": "2026-11-28", "period": "week"},
    ).json()
    assert focus_hist["target_minutes"] == [25, 25, 25, 60, 60, 60, 60]
    focus_by_date = {p["date"]: p for p in focus_hist["points"]}
    assert focus_by_date["2026-11-24"]["met_target"] is True
    assert focus_by_date["2026-11-27"]["met_target"] is False

    # 3. Startup backfill in init_db populates missing history for legacy habits
    conn = get_connection()
    try:
        cur = conn.execute(
            """
            INSERT INTO habits (name, category, habit_type, max_minutes_per_day, created_at)
            VALUES ('Legacy Cap', 'Mindset', 'limit', 45, '2026-11-20T09:00:00')
            """
        )
        legacy_id = cur.lastrowid
        conn.commit()
        init_db(conn)
        rows = conn.execute(
            "SELECT target_minutes, effective_date FROM habit_target_history WHERE habit_id = ?",
            (legacy_id,),
        ).fetchall()
        assert len(rows) == 1
        assert rows[0]["target_minutes"] == 45
        assert rows[0]["effective_date"] == "2026-11-20"
    finally:
        conn.close()


def test_cors_origin_regex_defaults_and_tailscale_env(
    client: TestClient, monkeypatch
) -> None:
    """CORS preserves localhost defaults, rejects extension/untrusted origins, and honors env override."""
    import re

    from fastapi import FastAPI
    from fastapi.middleware.cors import CORSMiddleware

    from backend.main import build_cors_origin_regex

    # Default app allows loopback and .localhost origins.
    for origin in (
        "http://127.0.0.1:8000",
        "http://habit-orbit.localhost:8000",
    ):
        resp = client.options(
            "/api/health",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
            },
        )
        assert resp.headers.get("access-control-allow-origin") == origin

    # Default app rejects legacy chrome-extension://, untrusted external origins, and spoofed .ts.net prefixes.
    for bad_origin in (
        "chrome-extension://abcdefghijklmnop",
        "https://evil.example.com",
        "https://g15.tail41ba90.ts.net.evil.com",
    ):
        resp = client.options(
            "/api/health",
            headers={
                "Origin": bad_origin,
                "Access-Control-Request-Method": "GET",
            },
        )
        assert resp.headers.get("access-control-allow-origin") is None

    # Strictly anchored env override permits the configured Tailscale HTTPS origin only.
    tailscale_regex = (
        r"^(?:http://(?:[a-z0-9-]+\.)?localhost(?::\d+)?"
        r"|http://127\.0\.0\.1(?::\d+)?"
        r"|https://[a-z0-9-]+\.[a-z0-9-]+\.ts\.net(?::\d+)?)$"
    )
    monkeypatch.setenv("CORS_ORIGIN_REGEX", tailscale_regex)
    pattern = build_cors_origin_regex()
    assert pattern == tailscale_regex
    assert re.fullmatch(pattern, "https://g15.tail41ba90.ts.net:8000") is not None
    assert re.fullmatch(pattern, "chrome-extension://abcdefghijklmnop") is None
    assert re.fullmatch(pattern, "https://g15.tail41ba90.ts.net.evil.com") is None
    assert re.fullmatch(pattern, "http://g15.tail41ba90.ts.net:8000") is None

    temp_app = FastAPI()
    temp_app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=pattern,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @temp_app.get("/api/health")
    def _health() -> dict[str, str]:
        return {"status": "ok"}

    temp_client = TestClient(temp_app)
    ok = temp_client.options(
        "/api/health",
        headers={
            "Origin": "https://g15.tail41ba90.ts.net:8000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert ok.headers.get("access-control-allow-origin") == "https://g15.tail41ba90.ts.net:8000"
    blocked = temp_client.options(
        "/api/health",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert blocked.headers.get("access-control-allow-origin") is None


def test_widget_summary_empty_db(client: TestClient) -> None:
    """GET /api/widget/summary returns zeroed flat JSON and no-cache headers on an empty database."""
    resp = client.get("/api/widget/summary", params={"today": "2026-11-28"})
    assert resp.status_code == 200
    assert resp.headers.get("cache-control") == "no-store, no-cache, must-revalidate"
    assert resp.headers.get("pragma") == "no-cache"
    assert resp.headers.get("expires") == "0"
    data = resp.json()
    assert set(data.keys()) == {
        "date",
        "today_completed",
        "today_total",
        "today_pct",
        "remaining_count",
        "top_streak",
        "top_streak_habit",
        "habits",
    }
    assert data == {
        "date": "2026-11-28",
        "today_completed": 0,
        "today_total": 0,
        "today_pct": 0,
        "remaining_count": 0,
        "top_streak": 0,
        "top_streak_habit": "",
        "habits": [],
    }

    default_resp = client.get("/api/widget/summary")
    assert default_resp.status_code == 200
    assert default_resp.json()["date"] == date.today().isoformat()


def test_widget_summary_mixed_types_ordering_archive_and_limit(client: TestClient) -> None:
    """Widget summary handles positive/limit/focus_timer, excludes archived, orders deterministically, and truncates."""
    today = "2026-11-28"

    # Positive habit A: incomplete today, streak=0 (lower id)
    pos_a = client.post(
        "/api/habits",
        params={"today": "2026-11-25"},
        json={"name": "Stretch", "emoji": "🧘", "color": "emerald"},
    ).json()["id"]

    # Positive habit B: incomplete today, streak=2 via yesterday grace period (completed 26 & 27)
    pos_b = client.post(
        "/api/habits",
        params={"today": "2026-11-25"},
        json={"name": "Read", "emoji": "📚", "color": "indigo"},
    ).json()["id"]
    for d in ("2026-11-26", "2026-11-27"):
        client.post("/api/logs", json={"habit_id": pos_b, "completed_date": d, "today": today})

    # Positive habit C: incomplete today, streak=0 (higher id than pos_a -> after pos_a)
    pos_c = client.post(
        "/api/habits",
        params={"today": "2026-11-25"},
        json={"name": "Walk", "emoji": "🚶", "color": "sky"},
    ).json()["id"]

    # Limit habit: created 2026-11-26, within budget today -> completed_today=True, streak=3
    lim_id = client.post(
        "/api/habits",
        json={
            "name": "YouTube Cap",
            "emoji": "📵",
            "color": "rose",
            "habit_type": "limit",
            "max_minutes_per_day": 30,
            "tracked_domains": ["youtube.com"],
        },
    ).json()["id"]
    conn = get_connection()
    try:
        conn.execute(
            "UPDATE habits SET created_at = ? WHERE id = ?",
            ("2026-11-26T09:00:00", lim_id),
        )
        conn.commit()
    finally:
        conn.close()

    # Focus timer habit: completed today (60/60m) -> completed_today=True, streak=1
    foc_id = client.post(
        "/api/habits",
        params={"today": "2026-11-26"},
        json={
            "name": "Deep Work",
            "emoji": "⏱️",
            "color": "amber",
            "habit_type": "focus_timer",
            "target_minutes_per_day": 60,
        },
    ).json()["id"]
    client.post(
        "/api/focus/sync",
        json={"habit_id": foc_id, "date": today, "delta_seconds": 3600, "today": today},
    )

    # Archived habit with long streak must be excluded from counts, top_streak, and habits.
    arch_id = client.post(
        "/api/habits",
        params={"today": "2026-11-20"},
        json={"name": "Old Habit", "emoji": "📦", "color": "indigo"},
    ).json()["id"]
    for d in ("2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"):
        client.post("/api/logs", json={"habit_id": arch_id, "completed_date": d, "today": today})
    assert client.delete(f"/api/habits/{arch_id}").status_code == 200

    # Full summary (default limit=6 returns all 5 active habits)
    resp = client.get("/api/widget/summary", params={"today": today})
    assert resp.status_code == 200
    data = resp.json()

    assert isinstance(data["date"], str)
    assert isinstance(data["today_completed"], int)
    assert isinstance(data["today_total"], int)
    assert isinstance(data["today_pct"], int)
    assert isinstance(data["remaining_count"], int)
    assert isinstance(data["top_streak"], int)
    assert isinstance(data["top_streak_habit"], str)
    assert isinstance(data["habits"], list)

    assert data["date"] == today
    assert data["today_total"] == 5
    assert data["today_completed"] == 2
    assert data["today_pct"] == 40
    assert data["remaining_count"] == 3
    assert data["top_streak"] == 3
    assert data["top_streak_habit"] == "📵 YouTube Cap"

    # Deterministic order: incomplete first (by -streak, then id ASC), then completed (by -streak, then id ASC)
    assert [h["id"] for h in data["habits"]] == [pos_b, pos_a, pos_c, lim_id, foc_id]

    for item in data["habits"]:
        assert set(item.keys()) == {
            "id",
            "name",
            "emoji",
            "color",
            "habit_type",
            "completed_today",
            "current_streak",
        }
        assert isinstance(item["id"], int)
        assert isinstance(item["name"], str)
        assert isinstance(item["emoji"], str)
        assert isinstance(item["color"], str)
        assert item["habit_type"] in {"positive", "limit", "focus_timer"}
        assert isinstance(item["completed_today"], bool)
        assert isinstance(item["current_streak"], int)

    # limit truncates habits list only; aggregates still reflect all 5 active habits.
    limited = client.get("/api/widget/summary", params={"today": today, "limit": 2}).json()
    assert limited["today_total"] == 5
    assert limited["today_completed"] == 2
    assert limited["remaining_count"] == 3
    assert limited["top_streak"] == 3
    assert limited["top_streak_habit"] == "📵 YouTube Cap"
    assert [h["id"] for h in limited["habits"]] == [pos_b, pos_a]


def test_widget_summary_validation(client: TestClient) -> None:
    """Widget summary enforces limit bounds (1..20) and valid YYYY-MM-DD today."""
    assert client.get("/api/widget/summary", params={"limit": 0}).status_code == 422
    assert client.get("/api/widget/summary", params={"limit": 21}).status_code == 422
    assert client.get("/api/widget/summary", params={"limit": 12}).status_code == 200
    assert client.get("/api/widget/summary", params={"limit": 20}).status_code == 200
    assert client.get("/api/widget/summary", params={"today": "not-a-date"}).status_code == 400


def test_widget_summary_default_limit_12(client: TestClient) -> None:
    """GET /api/widget/summary defaults to 12 habits while keeping full aggregates."""
    for i in range(14):
        resp = client.post("/api/habits", json={"name": f"Habit {i + 1}"})
        assert resp.status_code == 201

    default_data = client.get("/api/widget/summary").json()
    assert default_data["today_total"] == 14
    assert len(default_data["habits"]) == 12

    max_data = client.get("/api/widget/summary", params={"limit": 20}).json()
    assert max_data["today_total"] == 14
    assert len(max_data["habits"]) == 14


def test_log_toggle_omits_date_and_rejects_auto_tracked(client: TestClient) -> None:
    """POST /api/logs defaults to today when completed_date/today are omitted and rejects auto-tracked habits."""
    expected_today = date.today().isoformat()

    pos_id = client.post("/api/habits", json={"name": "Read"}).json()["id"]
    on_resp = client.post("/api/logs", json={"habit_id": pos_id})
    assert on_resp.status_code == 200
    assert on_resp.json() == {
        "habit_id": pos_id,
        "completed_date": expected_today,
        "completed": True,
    }

    off_resp = client.post("/api/logs", json={"habit_id": pos_id})
    assert off_resp.status_code == 200
    assert off_resp.json() == {
        "habit_id": pos_id,
        "completed_date": expected_today,
        "completed": False,
    }

    limit_id = client.post(
        "/api/habits",
        json={
            "name": "YouTube Cap",
            "habit_type": "limit",
            "max_minutes_per_day": 30,
            "tracked_domains": ["youtube.com"],
        },
    ).json()["id"]
    focus_id = client.post(
        "/api/habits",
        json={
            "name": "Deep Work",
            "habit_type": "focus_timer",
            "target_minutes_per_day": 45,
        },
    ).json()["id"]

    for auto_id in (limit_id, focus_id):
        resp = client.post("/api/logs", json={"habit_id": auto_id})
        assert resp.status_code == 400

    conn = get_connection()
    try:
        count = conn.execute("SELECT COUNT(*) FROM completions").fetchone()[0]
        assert count == 0
    finally:
        conn.close()


def test_gzip_and_cache_headers(client: TestClient) -> None:
    """Verify GZip compression and cache-control headers across static and widget routes."""
    root = client.get("/", headers={"Accept-Encoding": "gzip"})
    assert root.status_code == 200
    assert root.headers.get("content-encoding") == "gzip"
    root_cc = root.headers.get("cache-control", "")
    assert "no-cache, must-revalidate" in root_cc
    assert "no-store" not in root_cc

    main_js = client.get("/js/main.js", headers={"Accept-Encoding": "gzip"})
    assert main_js.status_code == 200
    assert main_js.headers.get("cache-control") == "public, max-age=300, must-revalidate"

    widget = client.get("/api/widget/summary", headers={"Accept-Encoding": "gzip"})
    assert widget.status_code == 200
    assert widget.headers.get("cache-control") == "no-store, no-cache, must-revalidate"
    assert widget.headers.get("pragma") == "no-cache"
    assert widget.headers.get("expires") == "0"


def test_pwa_manifest_and_ios_meta_tags(client: TestClient) -> None:
    """Verify standalone PWA manifest fields and iOS home-screen meta tags on root HTML."""
    manifest_resp = client.get("/manifest.webmanifest")
    assert manifest_resp.status_code == 200
    manifest = manifest_resp.json()
    assert manifest.get("scope") == "/"
    assert manifest.get("start_url") == "/"
    assert manifest.get("display") == "standalone"

    html = client.get("/").text
    for tag in (
        "apple-mobile-web-app-capable",
        "apple-mobile-web-app-status-bar-style",
        "apple-mobile-web-app-title",
        "apple-touch-icon",
    ):
        assert tag in html


def test_scriptable_widget_readonly_and_cache_invariants() -> None:
    """Verify Scriptable widget stays read-only with local cache fallback."""
    widget_path = (
        Path(__file__).resolve().parent.parent / "mobile" / "scriptable" / "habit-widget.js"
    )
    content = widget_path.read_text(encoding="utf-8")

    for forbidden in ("addButton", "widgetAction", "/api/logs"):
        assert forbidden not in content

    for required in ("w.url = BASE_URL", "FileManager.local()", "orbit-widget-cache.json"):
        assert required in content
