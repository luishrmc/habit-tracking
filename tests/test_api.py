"""Integration tests for habit CRUD, book reading habits, daily log toggles, stats, and widget API."""

from __future__ import annotations

import json
from datetime import date, timedelta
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
    assert habit["habit_type"] == "positive"
    assert habit["archived_at"] is None

    list_resp = client.get("/api/habits", params={"today": "2026-11-27"})
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    del_resp = client.delete(f"/api/habits/{habit_id}")
    assert del_resp.status_code == 200
    assert del_resp.json() == {"archived": True, "id": habit_id}

    assert client.get("/api/habits", params={"today": "2026-11-27"}).json() == []
    assert client.delete(f"/api/habits/{habit_id}").status_code == 404


def test_removed_habit_types_rejected(client: TestClient) -> None:
    """Removed habit types return 422 and removed endpoints return 404."""
    for removed_type in ("limit", "focus_timer"):
        resp = client.post(
            "/api/habits",
            json={"name": f"Old {removed_type}", "habit_type": removed_type},
        )
        assert resp.status_code == 422

    assert client.get("/api/pomodoro/state").status_code == 404
    assert client.get("/api/usage/history", params={"habit_id": 1}).status_code == 404
    # StaticFiles mounted at "/" handles GET with 404 and POST with 405 once the route is removed.
    assert (
        client.post(
            "/api/focus/sync",
            json={"habit_id": 1, "date": "2026-11-28", "delta_seconds": 60},
        ).status_code
        in (404, 405)
    )


def test_book_habit_lifecycle_and_page_math(client: TestClient) -> None:
    """Book habits compute deterministic daily page ranges, custom starts, caps, and uncheck rollback."""
    # Validation requires total_pages, pages_per_day, and starting_page <= total_pages.
    assert client.post("/api/habits", json={"name": "Bad Book", "habit_type": "book"}).status_code == 422
    assert (
        client.post(
            "/api/habits",
            json={
                "name": "Bad Start",
                "habit_type": "book",
                "total_pages": 100,
                "pages_per_day": 20,
                "starting_page": 101,
            },
        ).status_code
        == 422
    )

    # Create book habit with total_pages=295, pages_per_day=20, starting_page=1.
    created = client.post(
        "/api/habits",
        params={"today": "2026-11-28"},
        json={
            "name": "Atomic Habits",
            "category": "Growth",
            "emoji": "📖",
            "color": "indigo",
            "habit_type": "book",
            "total_pages": 295,
            "pages_per_day": 20,
            "starting_page": 1,
        },
    )
    assert created.status_code == 201
    book = created.json()
    bid = book["id"]
    assert book["habit_type"] == "book"
    assert book["pages_read"] == 0
    assert book["book_start_page"] == 1
    assert book["book_end_page"] == 20
    assert book["book_range_label"] == "p. 1–20"
    assert book["is_finished"] is False

    # Check Day 1 -> pages_read=20, still displays p. 1–20 for today.
    client.post(
        "/api/logs",
        json={"habit_id": bid, "completed_date": "2026-11-28", "today": "2026-11-28"},
    )
    after_check = client.get("/api/habits", params={"today": "2026-11-28"}).json()[0]
    assert after_check["pages_read"] == 20
    assert after_check["book_range_label"] == "p. 1–20"
    assert after_check["current_streak"] == 1

    # Uncheck Day 1 -> rolls back to 0/295.
    client.post(
        "/api/logs",
        json={"habit_id": bid, "completed_date": "2026-11-28", "today": "2026-11-28"},
    )
    rolled_back = client.get("/api/habits", params={"today": "2026-11-28"}).json()[0]
    assert rolled_back["pages_read"] == 0
    assert rolled_back["book_range_label"] == "p. 1–20"

    # Check Day 1 (2026-11-28), view Day 2 (2026-11-29) -> p. 21–40.
    client.post(
        "/api/logs",
        json={"habit_id": bid, "completed_date": "2026-11-28", "today": "2026-11-29"},
    )
    day2 = client.get("/api/habits", params={"today": "2026-11-29"}).json()[0]
    assert day2["pages_read"] == 20
    assert day2["book_start_page"] == 21
    assert day2["book_end_page"] == 40
    assert day2["book_range_label"] == "p. 21–40"

    # Custom starting_page=41 of 320 -> 40/320, p. 41–60.
    custom = client.post(
        "/api/habits",
        params={"today": "2026-11-28"},
        json={
            "name": "Dune",
            "category": "Growth",
            "habit_type": "book",
            "total_pages": 320,
            "pages_per_day": 20,
            "starting_page": 41,
        },
    ).json()
    assert custom["pages_read"] == 40
    assert custom["book_range_label"] == "p. 41–60"

    # Final-day cap: start=281, total=295 -> p. 281–295; check finishes -> 295/295, "Finished".
    cap = client.post(
        "/api/habits",
        params={"today": "2026-11-28"},
        json={
            "name": "Short Book",
            "habit_type": "book",
            "total_pages": 295,
            "pages_per_day": 20,
            "starting_page": 281,
        },
    ).json()
    assert cap["book_range_label"] == "p. 281–295"
    assert cap["is_finished"] is False

    client.post(
        "/api/logs",
        json={"habit_id": cap["id"], "completed_date": "2026-11-28", "today": "2026-11-28"},
    )
    cap_done = [
        h for h in client.get("/api/habits", params={"today": "2026-11-28"}).json() if h["id"] == cap["id"]
    ][0]
    assert cap_done["pages_read"] == 295
    assert cap_done["book_range_label"] == "Finished"
    assert cap_done["is_finished"] is True
    assert cap_done["book_progress_pct"] == 100

    # Single final page: start=295, total=295 -> "p. 295".
    single = client.post(
        "/api/habits",
        params={"today": "2026-11-28"},
        json={
            "name": "One Page Left",
            "habit_type": "book",
            "total_pages": 295,
            "pages_per_day": 20,
            "starting_page": 295,
        },
    ).json()
    assert single["book_range_label"] == "p. 295"
    assert single["is_finished"] is False


def test_log_toggle_idempotency_and_future_rejection(client: TestClient) -> None:
    """Toggling logs adds/removes completions and rejects future dates."""
    habit_id = client.post("/api/habits", json={"name": "Read 20 Pages"}).json()["id"]

    on_resp = client.post(
        "/api/logs",
        json={"habit_id": habit_id, "completed_date": "2026-11-27", "today": "2026-11-27"},
    )
    assert on_resp.status_code == 200
    assert on_resp.json()["completed"] is True

    off_resp = client.post(
        "/api/logs",
        json={"habit_id": habit_id, "completed_date": "2026-11-27", "today": "2026-11-27"},
    )
    assert off_resp.status_code == 200
    assert off_resp.json()["completed"] is False

    future_resp = client.post(
        "/api/logs",
        json={"habit_id": habit_id, "completed_date": "2026-11-28", "today": "2026-11-27"},
    )
    assert future_resp.status_code == 400


def test_complete_all_today_and_weekly_stats(client: TestClient) -> None:
    """Completing all positive and book habits updates KPIs and 7-day Monday-Sunday rates."""
    h1 = client.post("/api/habits", json={"name": "Run", "category": "Health"}).json()["id"]
    h2 = client.post(
        "/api/habits",
        json={
            "name": "Meditate Book",
            "category": "Mindset",
            "habit_type": "book",
            "total_pages": 200,
            "pages_per_day": 10,
        },
    ).json()["id"]

    client.post(
        "/api/logs",
        json={"habit_id": h1, "completed_date": "2026-11-26", "today": "2026-11-27"},
    )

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

    # Switching positive -> book without pages returns 422.
    assert (
        client.patch(f"/api/habits/{hid}", json={"habit_type": "book"}).status_code == 422
    )

    # Switching positive -> book with valid pages succeeds.
    to_book = client.patch(
        f"/api/habits/{hid}",
        params={"today": "2026-11-27"},
        json={"habit_type": "book", "total_pages": 100, "pages_per_day": 10, "starting_page": 1},
    )
    assert to_book.status_code == 200
    assert to_book.json()["habit_type"] == "book"
    assert to_book.json()["pages_read"] == 10
    assert to_book.json()["book_range_label"] == "p. 1–10"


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
    """GET /api/export returns schema_version, categories, habits, completions, habit_log_meta, and medal_history."""
    hid = client.post("/api/habits", json={"name": "Walk"}).json()["id"]
    client.post(
        "/api/logs",
        json={"habit_id": hid, "completed_date": "2026-11-27", "today": "2026-11-27"},
    )

    resp = client.get("/api/export")
    assert resp.status_code == 200
    assert 'attachment; filename="orbit-habits-backup-' in resp.headers.get("content-disposition", "")
    data = resp.json()
    assert set(data.keys()) == {
        "schema_version",
        "exported_at",
        "categories",
        "habits",
        "completions",
        "habit_log_meta",
        "medal_history",
    }
    assert data["schema_version"] == 1
    assert len(data["categories"]) == 3
    assert len(data["habits"]) == 1
    assert len(data["completions"]) == 1
    assert data["habit_log_meta"] == []
    assert data["medal_history"] == []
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

    for hid, day in [(h1, "2026-11-01"), (h2, "2026-11-01"), (h1, "2026-11-02"), (h2, "2026-10-15")]:
        assert (
            client.post(
                "/api/logs",
                json={"habit_id": hid, "completed_date": day, "today": "2026-11-03"},
            ).status_code
            == 200
        )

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
    assert stats_nov["perfect_days"] == 2
    assert stats_nov["daily_avg_pct"] == 67
    assert stats_nov["weekly_target_total"] == 43
    assert stats_nov["weekly_checks"] == 3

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

    new_week = client.get("/api/habits", params={"today": "2026-11-30", "week_offset": 0}).json()
    assert new_week[0]["completed_dates"] == []

    prev_week = client.get("/api/habits", params={"today": "2026-11-30", "week_offset": -1}).json()
    assert prev_week[0]["completed_dates"] == ["2026-11-28"]

    new_stats = client.get("/api/stats", params={"today": "2026-11-30", "week_offset": 0}).json()
    assert new_stats["week_start"] == "2026-11-30"
    assert new_stats["weekly_checks"] == 0


def test_custom_categories_max_five_limit(client: TestClient) -> None:
    """Categories start with 3 defaults and reject creation beyond 5 total."""
    initial = client.get("/api/categories").json()
    assert len(initial) == 3

    assert client.post("/api/categories", json={"name": "Finance"}).status_code == 201
    assert client.post("/api/categories", json={"name": "Social"}).status_code == 201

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


def test_cors_origin_regex_defaults_and_tailscale_env(
    client: TestClient, monkeypatch
) -> None:
    """CORS preserves localhost defaults, rejects untrusted origins, and honors env override."""
    import re

    from fastapi import FastAPI
    from fastapi.middleware.cors import CORSMiddleware

    from backend.main import build_cors_origin_regex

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

    tailscale_regex = (
        r"^(?:http://(?:[a-z0-9-]+\.)?localhost(?::\d+)?"
        r"|http://127\.0\.0\.1(?::\d+)?"
        r"|https://[a-z0-9-]+\.[a-z0-9-]+\.ts\.net(?::\d+)?)$"
    )
    monkeypatch.setenv("CORS_ORIGIN_REGEX", tailscale_regex)
    pattern = build_cors_origin_regex()
    assert pattern == tailscale_regex
    assert re.fullmatch(pattern, "https://g15.tail41ba90.ts.net:8000") is not None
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
    assert data == {
        "date": "2026-11-28",
        "today_completed": 0,
        "today_total": 0,
        "today_pct": 0,
        "remaining_count": 0,
        "top_streak": 0,
        "top_streak_unit": "d",
        "top_streak_habit": None,
        "habits": [],
        "visual_state": {
            "status": "thriving",
            "missed_days": 0,
            "completion_ratio_today": 0.0,
            "headline": "All systems in orbit",
        },
        "featured_badges": [],
    }

    default_resp = client.get("/api/widget/summary")
    assert default_resp.status_code == 200
    assert default_resp.json()["date"] == date.today().isoformat()


def test_widget_summary_book_habit_fields(client: TestClient) -> None:
    """Widget summary populates book_range_label, pages_read, total_pages, and is_finished."""
    today = "2026-11-28"

    pos_id = client.post(
        "/api/habits",
        params={"today": "2026-11-25"},
        json={"name": "Stretch", "emoji": "🧘", "color": "emerald"},
    ).json()["id"]

    book_id = client.post(
        "/api/habits",
        params={"today": "2026-11-25"},
        json={
            "name": "Deep Reading",
            "emoji": "📚",
            "color": "indigo",
            "habit_type": "book",
            "total_pages": 200,
            "pages_per_day": 20,
            "starting_page": 21,
        },
    ).json()["id"]

    # Complete yesterday so streak=1 and today's range advances to p. 41–60.
    client.post(
        "/api/logs",
        json={"habit_id": book_id, "completed_date": "2026-11-27", "today": today},
    )

    resp = client.get("/api/widget/summary", params={"today": today})
    assert resp.status_code == 200
    data = resp.json()
    by_id = {h["id"]: h for h in data["habits"]}

    assert by_id[pos_id]["habit_type"] == "positive"
    assert by_id[pos_id]["book_range_label"] is None
    assert by_id[pos_id]["pages_read"] is None
    assert by_id[pos_id]["total_pages"] is None
    assert by_id[pos_id]["is_finished"] is False

    assert by_id[book_id]["habit_type"] == "book"
    assert by_id[book_id]["book_range_label"] == "p. 41–60"
    assert by_id[book_id]["pages_read"] == 40
    assert by_id[book_id]["total_pages"] == 200
    assert by_id[book_id]["is_finished"] is False
    assert by_id[book_id]["current_streak"] == 1

    # Archived habit excluded from widget summary.
    arch_id = client.post("/api/habits", json={"name": "Archived"}).json()["id"]
    assert client.delete(f"/api/habits/{arch_id}").status_code == 200
    after_arch = client.get("/api/widget/summary", params={"today": today}).json()
    assert after_arch["today_total"] == 2
    assert all(h["id"] != arch_id for h in after_arch["habits"])

    # Deterministic ordering: book_id (incomplete, streak=1) before pos_id (incomplete, streak=0).
    assert [h["id"] for h in after_arch["habits"]] == [book_id, pos_id]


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


def test_log_toggle_omits_date_for_positive_and_book(client: TestClient) -> None:
    """POST /api/logs defaults to today when completed_date/today are omitted for positive and book habits."""
    expected_today = date.today().isoformat()

    pos_id = client.post("/api/habits", json={"name": "Read"}).json()["id"]
    book_id = client.post(
        "/api/habits",
        json={"name": "Book", "habit_type": "book", "total_pages": 100, "pages_per_day": 10},
    ).json()["id"]

    for hid in (pos_id, book_id):
        on_resp = client.post("/api/logs", json={"habit_id": hid})
        assert on_resp.status_code == 200
        assert on_resp.json() == {
            "habit_id": hid,
            "completed_date": expected_today,
            "completed": True,
        }
        off_resp = client.post("/api/logs", json={"habit_id": hid})
        assert off_resp.status_code == 200
        assert off_resp.json() == {
            "habit_id": hid,
            "completed_date": expected_today,
            "completed": False,
        }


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


def test_scheduled_habit_weekly_quota_streak_and_validation(client: TestClient) -> None:
    """Scheduled habits enforce 1..7 weekly targets, track Mon-Sun quotas, and roll back on uncheck."""
    assert (
        client.post(
            "/api/habits",
            json={"name": "Bad Zero", "habit_type": "scheduled", "target_per_week": 0},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/habits",
            json={"name": "Bad Eight", "habit_type": "scheduled", "target_per_week": 8},
        ).status_code
        == 422
    )

    created = client.post(
        "/api/habits",
        params={"today": "2026-11-28"},
        json={
            "name": "Strength Training",
            "category": "Health",
            "emoji": "🏋️",
            "color": "emerald",
            "habit_type": "scheduled",
            "target_per_week": 3,
        },
    )
    assert created.status_code == 201
    habit = created.json()
    hid = habit["id"]
    assert habit["habit_type"] == "scheduled"
    assert habit["streak_unit"] == "weeks"
    assert habit["week_completed"] == 0
    assert habit["week_target"] == 3
    assert habit["display_badge"] == "0/3 wk"

    # Log 3 non-consecutive days in previous week (2026-11-16 Mon - 2026-11-22 Sun).
    for d in ("2026-11-16", "2026-11-18", "2026-11-20"):
        assert (
            client.post(
                "/api/logs",
                json={"habit_id": hid, "completed_date": d, "today": "2026-11-25"},
            ).status_code
            == 200
        )

    # Current week (2026-11-23..2026-11-29) has 0 logs so far -> grace keeps current_streak=1.
    mid_week = client.get("/api/habits", params={"today": "2026-11-25"}).json()[0]
    assert mid_week["current_streak"] == 1
    assert mid_week["best_streak"] == 1
    assert mid_week["week_completed"] == 0
    assert mid_week["display_badge"] == "0/3 wk"

    # Log 3 days in current week with rest days between them -> streak advances to 2 weeks.
    for d in ("2026-11-23", "2026-11-25", "2026-11-27"):
        client.post(
            "/api/logs",
            json={"habit_id": hid, "completed_date": d, "today": "2026-11-28"},
        )

    after_quota = client.get("/api/habits", params={"today": "2026-11-28"}).json()[0]
    assert after_quota["current_streak"] == 2
    assert after_quota["best_streak"] == 2
    assert after_quota["week_completed"] == 3
    assert after_quota["display_badge"] == "3/3 wk"

    # Uncheck one log -> drops back to 2/3 wk and streak falls back to 1 (grace on prior week).
    client.post(
        "/api/logs",
        json={"habit_id": hid, "completed_date": "2026-11-27", "today": "2026-11-28"},
    )
    rolled_back = client.get("/api/habits", params={"today": "2026-11-28"}).json()[0]
    assert rolled_back["week_completed"] == 2
    assert rolled_back["display_badge"] == "2/3 wk"
    assert rolled_back["current_streak"] == 1

    # PATCH target_per_week=0 / 8 -> 422; valid edit to 2 meets current week's quota again.
    assert client.patch(f"/api/habits/{hid}", json={"target_per_week": 0}).status_code == 422
    assert client.patch(f"/api/habits/{hid}", json={"target_per_week": 8}).status_code == 422
    edited = client.patch(
        f"/api/habits/{hid}",
        params={"today": "2026-11-28"},
        json={"target_per_week": 2},
    )
    assert edited.status_code == 200
    assert edited.json()["week_target"] == 2
    assert edited.json()["display_badge"] == "2/2 wk"
    assert edited.json()["current_streak"] == 2


def test_milestone_habit_lifecycle_and_range_math(client: TestClient) -> None:
    """Milestone habits persist config_json, advance daily ranges, cap final units, and roll back."""
    assert (
        client.post("/api/habits", json={"name": "Bad Milestone", "habit_type": "milestone"}).status_code
        == 422
    )
    assert (
        client.post(
            "/api/habits",
            json={
                "name": "Bad Start",
                "habit_type": "milestone",
                "total_units": 10,
                "daily_goal_units": 2,
                "start_unit": 11,
            },
        ).status_code
        == 422
    )

    created = client.post(
        "/api/habits",
        params={"today": "2026-11-28"},
        json={
            "name": "Rust Course",
            "category": "Growth",
            "emoji": "🦀",
            "color": "indigo",
            "habit_type": "milestone",
            "unit_label": "Lesson",
            "total_units": 11,
            "daily_goal_units": 2,
            "start_unit": 1,
        },
    )
    assert created.status_code == 201
    ms = created.json()
    mid = ms["id"]
    assert ms["habit_type"] == "milestone"
    assert ms["unit_label"] == "Lesson"
    assert ms["total_units"] == 11
    assert ms["daily_goal_units"] == 2
    assert ms["start_unit"] == 1
    assert ms["units_read"] == 0
    assert ms["milestone_range_label"] == "Lesson 1–2"
    assert ms["display_badge"] == "L1–2"
    assert ms["is_finished"] is False

    # Check Day 1 -> units_read=2, view Day 2 -> Lesson 3–4
    client.post(
        "/api/logs",
        json={"habit_id": mid, "completed_date": "2026-11-28", "today": "2026-11-28"},
    )
    day1_done = client.get("/api/habits", params={"today": "2026-11-28"}).json()[0]
    assert day1_done["units_read"] == 2
    assert day1_done["milestone_range_label"] == "Lesson 1–2"

    day2 = client.get("/api/habits", params={"today": "2026-11-29"}).json()[0]
    assert day2["milestone_start"] == 3
    assert day2["milestone_end"] == 4
    assert day2["milestone_range_label"] == "Lesson 3–4"
    assert day2["display_badge"] == "L3–4"

    # Uncheck Day 1 -> rolls back to 0/11
    client.post(
        "/api/logs",
        json={"habit_id": mid, "completed_date": "2026-11-28", "today": "2026-11-28"},
    )
    rolled = client.get("/api/habits", params={"today": "2026-11-28"}).json()[0]
    assert rolled["units_read"] == 0
    assert rolled["milestone_range_label"] == "Lesson 1–2"

    # Custom start_unit near end: start=10 of 11 -> Lesson 10–11; check -> Completed / Done
    patched = client.patch(
        f"/api/habits/{mid}",
        params={"today": "2026-11-28"},
        json={"start_unit": 10},
    )
    assert patched.status_code == 200
    assert patched.json()["units_read"] == 9
    assert patched.json()["milestone_range_label"] == "Lesson 10–11"
    assert patched.json()["display_badge"] == "L10–11"

    client.post(
        "/api/logs",
        json={"habit_id": mid, "completed_date": "2026-11-28", "today": "2026-11-28"},
    )
    finished = client.get("/api/habits", params={"today": "2026-11-28"}).json()[0]
    assert finished["units_read"] == 11
    assert finished["milestone_progress_pct"] == 100
    assert finished["milestone_range_label"] == "Completed"
    assert finished["display_badge"] == "Done"
    assert finished["is_finished"] is True


def test_widget_summary_display_badges(client: TestClient) -> None:
    """GET /api/widget/summary returns generic display_badge and streak_unit for all habit types."""
    today = "2026-11-28"

    pos_id = client.post("/api/habits", json={"name": "Stretch"}).json()["id"]
    book_id = client.post(
        "/api/habits",
        json={
            "name": "Atomic Habits",
            "habit_type": "book",
            "total_pages": 200,
            "pages_per_day": 20,
            "starting_page": 1,
        },
    ).json()["id"]
    sched_id = client.post(
        "/api/habits",
        json={
            "name": "Gym",
            "habit_type": "scheduled",
            "target_per_week": 4,
        },
    ).json()["id"]
    ms_id = client.post(
        "/api/habits",
        json={
            "name": "System Design",
            "habit_type": "milestone",
            "unit_label": "Module",
            "total_units": 12,
            "daily_goal_units": 2,
            "start_unit": 7,
        },
    ).json()["id"]

    # Log Gym once this week (2026-11-27 Fri)
    client.post(
        "/api/logs",
        json={"habit_id": sched_id, "completed_date": "2026-11-27", "today": today},
    )

    resp = client.get("/api/widget/summary", params={"today": today})
    assert resp.status_code == 200
    assert resp.headers.get("cache-control") == "no-store, no-cache, must-revalidate"
    by_id = {h["id"]: h for h in resp.json()["habits"]}

    assert by_id[pos_id]["display_badge"] is None
    assert by_id[pos_id]["streak_unit"] == "days"

    assert by_id[book_id]["display_badge"] == "p. 1–20"
    assert by_id[book_id]["streak_unit"] == "days"

    assert by_id[sched_id]["display_badge"] == "1/4 wk"
    assert by_id[sched_id]["streak_unit"] == "weeks"

    assert by_id[ms_id]["display_badge"] == "M7–8"
    assert by_id[ms_id]["streak_unit"] == "days"


def test_counter_habit_lifecycle_and_validation(client: TestClient) -> None:
    """Counter habits validate targets, clamp decrements, sync completions, and reject /api/logs."""
    assert (
        client.post(
            "/api/habits",
            json={"name": "Bad Zero", "habit_type": "counter", "daily_target": 0},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/habits",
            json={"name": "Missing Target", "habit_type": "counter"},
        ).status_code
        == 422
    )

    today = "2026-11-28"
    created = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Hydrate",
            "category": "Health",
            "emoji": "💧",
            "color": "sky",
            "habit_type": "counter",
            "daily_target": 8,
            "step_size": 2,
            "unit_label": "glasses",
        },
    )
    assert created.status_code == 201
    habit = created.json()
    hid = habit["id"]
    assert habit["habit_type"] == "counter"
    assert habit["daily_target"] == 8.0
    assert habit["step_size"] == 2.0
    assert habit["unit_label"] == "glasses"
    assert habit["today_value"] == 0.0
    assert habit["display_badge"] == "0/8"

    # POST /api/logs rejects counter habits with 400.
    log_resp = client.post(
        "/api/logs",
        json={"habit_id": hid, "completed_date": today, "today": today},
    )
    assert log_resp.status_code == 400

    # Future date rejected on counter endpoint.
    assert (
        client.post(
            f"/api/habits/{hid}/counter",
            json={"date": "2026-11-29", "today": today, "delta": 2},
        ).status_code
        == 400
    )

    # Increment delta=2 x 4 -> completed only at 8.
    for step_idx in range(1, 4):
        resp = client.post(
            f"/api/habits/{hid}/counter",
            json={"date": today, "today": today, "delta": 2},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["value"] == float(step_idx * 2)
        assert body["completed"] is False
        assert body["display_badge"] == f"{step_idx * 2}/8"

    hit = client.post(
        f"/api/habits/{hid}/counter",
        json={"date": today, "today": today, "delta": 2},
    )
    assert hit.status_code == 200
    assert hit.json()["value"] == 8.0
    assert hit.json()["completed"] is True
    assert hit.json()["display_badge"] == "8/8"

    # Roll back from 8 -> 6 removes completion.
    rollback = client.post(
        f"/api/habits/{hid}/counter",
        json={"date": today, "today": today, "delta": -2},
    )
    assert rollback.status_code == 200
    assert rollback.json()["value"] == 6.0
    assert rollback.json()["completed"] is False
    assert rollback.json()["display_badge"] == "6/8"

    # Verify completions synced in GET /api/habits.
    listed = client.get("/api/habits", params={"today": today}).json()[0]
    assert listed["today_value"] == 6.0
    assert listed["completed_dates"] == []
    assert listed["display_badge"] == "6/8"

    # Clamp decrement below 0 to 0.0.
    client.post(
        f"/api/habits/{hid}/counter",
        json={"date": today, "today": today, "value": 0},
    )
    clamped = client.post(
        f"/api/habits/{hid}/counter",
        json={"date": today, "today": today, "delta": -2},
    )
    assert clamped.status_code == 200
    assert clamped.json()["value"] == 0.0
    assert clamped.json()["completed"] is False
    assert clamped.json()["display_badge"] == "0/8"

    # complete-all skips counter habits without mutating them.
    bulk = client.post("/api/logs/complete-all", json={"today": today})
    assert bulk.status_code == 200
    assert bulk.json()["added_count"] == 0


def test_checklist_habit_lifecycle_and_validation(client: TestClient) -> None:
    """Checklist habits enforce 2..10 items, toggle sub-tasks, sync completions, and reject /api/logs."""
    assert (
        client.post(
            "/api/habits",
            json={"name": "Too Few", "habit_type": "checklist", "checklist_items": ["Only one"]},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/habits",
            json={
                "name": "Too Many",
                "habit_type": "checklist",
                "checklist_items": [f"Item {i}" for i in range(11)],
            },
        ).status_code
        == 422
    )

    today = "2026-11-28"
    created = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Evening Reset",
            "category": "Mindset",
            "emoji": "🌙",
            "color": "indigo",
            "habit_type": "checklist",
            "checklist_items": ["Tidy desk", "Prep bag", "  ", "Read 10m"],
        },
    )
    assert created.status_code == 201
    habit = created.json()
    hid = habit["id"]
    assert habit["habit_type"] == "checklist"
    assert habit["checklist_items"] == ["Tidy desk", "Prep bag", "Read 10m"]
    assert habit["today_checked_indices"] == []
    assert habit["display_badge"] == "0/3"

    # POST /api/logs rejects checklist habits with 400.
    assert (
        client.post(
            "/api/logs",
            json={"habit_id": hid, "completed_date": today, "today": today},
        ).status_code
        == 400
    )

    # Out-of-range index returns 400.
    assert (
        client.post(
            f"/api/habits/{hid}/checklist",
            json={"date": today, "today": today, "toggle_index": 3},
        ).status_code
        == 400
    )

    # Toggle 2 of 3 -> incomplete, badge 2/3.
    client.post(
        f"/api/habits/{hid}/checklist",
        json={"date": today, "today": today, "toggle_index": 0},
    )
    partial = client.post(
        f"/api/habits/{hid}/checklist",
        json={"date": today, "today": today, "toggle_index": 1},
    )
    assert partial.status_code == 200
    assert partial.json()["checked_indices"] == [0, 1]
    assert partial.json()["completed"] is False
    assert partial.json()["display_badge"] == "2/3"

    # Toggle 3rd -> completed, badge 3/3.
    done = client.post(
        f"/api/habits/{hid}/checklist",
        json={"date": today, "today": today, "toggle_index": 2},
    )
    assert done.status_code == 200
    assert done.json()["checked_indices"] == [0, 1, 2]
    assert done.json()["completed"] is True
    assert done.json()["display_badge"] == "3/3"

    listed_done = client.get("/api/habits", params={"today": today}).json()[0]
    assert listed_done["completed_dates"] == [today]
    assert listed_done["current_streak"] == 1

    # Uncheck 1 -> rolls back to incomplete, badge 2/3.
    unchecked = client.post(
        f"/api/habits/{hid}/checklist",
        json={"date": today, "today": today, "toggle_index": 1},
    )
    assert unchecked.status_code == 200
    assert unchecked.json()["checked_indices"] == [0, 2]
    assert unchecked.json()["completed"] is False
    assert unchecked.json()["display_badge"] == "2/3"

    listed_after = client.get("/api/habits", params={"today": today}).json()[0]
    assert listed_after["completed_dates"] == []
    assert listed_after["current_streak"] == 0


def test_widget_summary_counter_and_checklist_badges(client: TestClient) -> None:
    """Widget summary exposes counter/checklist progress via display_badge with zero new top-level fields."""
    today = "2026-11-28"
    expected_keys = {
        "id",
        "name",
        "emoji",
        "color",
        "habit_type",
        "completed_today",
        "current_streak",
        "streak_unit",
        "display_badge",
        "book_range_label",
        "pages_read",
        "total_pages",
        "is_finished",
    }

    counter_id = client.post(
        "/api/habits",
        json={
            "name": "Water",
            "habit_type": "counter",
            "daily_target": 8,
            "step_size": 1,
            "unit_label": "glasses",
        },
    ).json()["id"]
    checklist_id = client.post(
        "/api/habits",
        json={
            "name": "Morning",
            "habit_type": "checklist",
            "checklist_items": ["Make bed", "Stretch", "Journal"],
        },
    ).json()["id"]

    client.post(
        f"/api/habits/{counter_id}/counter",
        json={"date": today, "today": today, "value": 5},
    )
    client.post(
        f"/api/habits/{checklist_id}/checklist",
        json={"date": today, "today": today, "checked_indices": [0, 2]},
    )

    resp = client.get("/api/widget/summary", params={"today": today})
    assert resp.status_code == 200
    assert resp.headers.get("cache-control") == "no-store, no-cache, must-revalidate"
    habits = resp.json()["habits"]
    by_id = {h["id"]: h for h in habits}

    for item in habits:
        assert set(item.keys()) == expected_keys

    assert by_id[counter_id]["display_badge"] == "5/8"
    assert by_id[counter_id]["completed_today"] is False

    assert by_id[checklist_id]["display_badge"] == "2/3"
    assert by_id[checklist_id]["completed_today"] is False


def test_clean_streak_habit_slips_restore_and_guards(client: TestClient) -> None:
    """Clean streak habits count clean days, reset on slip, restore on remove, and enforce guards."""
    today = "2026-11-28"
    start_date = "2026-11-17"  # 12 clean days inclusive through 2026-11-28

    assert (
        client.post(
            "/api/habits",
            json={"name": "Bad Date", "habit_type": "clean_streak", "start_date": "28-11-2026"},
        ).status_code
        == 422
    )

    created = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "No Sugar",
            "category": "Health",
            "emoji": "🛡️",
            "color": "emerald",
            "habit_type": "clean_streak",
            "start_date": start_date,
        },
    )
    assert created.status_code == 201
    habit = created.json()
    hid = habit["id"]
    assert habit["habit_type"] == "clean_streak"
    assert habit["start_date"] == start_date
    assert habit["current_streak"] == 12
    assert habit["best_streak"] == 12
    assert habit["today_is_slip"] is False
    assert habit["slip_dates"] == []
    assert habit["slip_notes"] == {}
    assert habit["display_badge"] == "12d"

    # POST /api/logs rejects clean_streak with 400.
    assert (
        client.post(
            "/api/logs",
            json={"habit_id": hid, "completed_date": today, "today": today},
        ).status_code
        == 400
    )

    # complete-all skips clean_streak.
    bulk = client.post("/api/logs/complete-all", json={"today": today})
    assert bulk.status_code == 200
    assert bulk.json()["added_count"] == 0

    # Future date rejected on slip endpoint.
    assert (
        client.post(
            f"/api/habits/{hid}/slip",
            json={"date": "2026-11-29", "today": today, "is_slip": True},
        ).status_code
        == 400
    )

    # Logging a slip today resets streak to 0 and preserves note & best_streak=11.
    slip_resp = client.post(
        f"/api/habits/{hid}/slip",
        json={"date": today, "today": today, "is_slip": True, "note": "Birthday cake"},
    )
    assert slip_resp.status_code == 200
    slip_body = slip_resp.json()
    assert slip_body["is_slip"] is True
    assert slip_body["note"] == "Birthday cake"
    assert slip_body["current_streak"] == 0
    assert slip_body["best_streak"] == 11
    assert slip_body["display_badge"] == "0d"

    listed_slip = client.get("/api/habits", params={"today": today}).json()[0]
    assert listed_slip["today_is_slip"] is True
    assert listed_slip["slip_dates"] == [today]
    assert listed_slip["slip_notes"] == {today: "Birthday cake"}
    assert listed_slip["current_streak"] == 0
    assert listed_slip["best_streak"] == 11
    assert listed_slip["display_badge"] == "0d"

    # Removing the slip restores the full 12-day streak.
    restore_resp = client.post(
        f"/api/habits/{hid}/slip",
        json={"date": today, "today": today, "is_slip": False},
    )
    assert restore_resp.status_code == 200
    assert restore_resp.json()["is_slip"] is False
    assert restore_resp.json()["current_streak"] == 12
    assert restore_resp.json()["best_streak"] == 12
    assert restore_resp.json()["display_badge"] == "12d"

    listed_restored = client.get("/api/habits", params={"today": today}).json()[0]
    assert listed_restored["today_is_slip"] is False
    assert listed_restored["slip_dates"] == []
    assert listed_restored["slip_notes"] == {}


def test_rating_habit_lifecycle_and_validation(client: TestClient) -> None:
    """Rating habits validate 1..5 bounds, sync completions, clear cleanly, and enforce guards."""
    today = "2026-11-28"
    created = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Daily Energy",
            "category": "Mindset",
            "emoji": "⚡",
            "color": "amber",
            "habit_type": "rating",
            "low_label": "Drained",
            "high_label": "Energized",
        },
    )
    assert created.status_code == 201
    habit = created.json()
    hid = habit["id"]
    assert habit["habit_type"] == "rating"
    assert habit["low_label"] == "Drained"
    assert habit["high_label"] == "Energized"
    assert habit["today_rating"] is None
    assert habit["daily_ratings"] == {}
    assert habit["display_badge"] == "–/5"

    # 0 and 6 rejected with 422.
    assert (
        client.post(
            f"/api/habits/{hid}/rating",
            json={"date": today, "today": today, "value": 0},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/habits/{hid}/rating",
            json={"date": today, "today": today, "value": 6},
        ).status_code
        == 422
    )

    # Future date rejected with 400.
    assert (
        client.post(
            f"/api/habits/{hid}/rating",
            json={"date": "2026-11-29", "today": today, "value": 4},
        ).status_code
        == 400
    )

    # POST /api/logs rejects rating with 400.
    assert (
        client.post(
            "/api/logs",
            json={"habit_id": hid, "completed_date": today, "today": today},
        ).status_code
        == 400
    )

    # complete-all skips rating.
    bulk = client.post("/api/logs/complete-all", json={"today": today})
    assert bulk.status_code == 200
    assert bulk.json()["added_count"] == 0

    # Setting rating 4 syncs completions and returns 4/5 badge.
    set_resp = client.post(
        f"/api/habits/{hid}/rating",
        json={"date": today, "today": today, "value": 4},
    )
    assert set_resp.status_code == 200
    assert set_resp.json() == {
        "habit_id": hid,
        "date": today,
        "value": 4,
        "completed": True,
        "display_badge": "4/5",
    }

    listed_rated = client.get("/api/habits", params={"today": today}).json()[0]
    assert listed_rated["today_rating"] == 4
    assert listed_rated["daily_ratings"] == {today: 4}
    assert listed_rated["completed_dates"] == [today]
    assert listed_rated["current_streak"] == 1
    assert listed_rated["display_badge"] == "4/5"

    # Clearing rating (value=None) removes completions row and resets badge to –/5.
    clear_resp = client.post(
        f"/api/habits/{hid}/rating",
        json={"date": today, "today": today, "value": None},
    )
    assert clear_resp.status_code == 200
    assert clear_resp.json() == {
        "habit_id": hid,
        "date": today,
        "value": None,
        "completed": False,
        "display_badge": "–/5",
    }

    listed_cleared = client.get("/api/habits", params={"today": today}).json()[0]
    assert listed_cleared["today_rating"] is None
    assert listed_cleared["daily_ratings"] == {}
    assert listed_cleared["completed_dates"] == []
    assert listed_cleared["current_streak"] == 0
    assert listed_cleared["display_badge"] == "–/5"


def test_widget_summary_clean_streak_and_rating_badges(client: TestClient) -> None:
    """Widget summary exposes clean_streak and rating badges with exact 13-key shape."""
    today = "2026-11-28"
    expected_keys = {
        "id",
        "name",
        "emoji",
        "color",
        "habit_type",
        "completed_today",
        "current_streak",
        "streak_unit",
        "display_badge",
        "book_range_label",
        "pages_read",
        "total_pages",
        "is_finished",
    }

    clean_id = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "No Caffeine",
            "habit_type": "clean_streak",
            "start_date": "2026-11-17",
        },
    ).json()["id"]
    rated_id = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Mood",
            "habit_type": "rating",
            "low_label": "Low",
            "high_label": "High",
        },
    ).json()["id"]
    unrated_id = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Energy",
            "habit_type": "rating",
        },
    ).json()["id"]

    client.post(
        f"/api/habits/{rated_id}/rating",
        json={"date": today, "today": today, "value": 4},
    )

    resp = client.get("/api/widget/summary", params={"today": today})
    assert resp.status_code == 200
    data = resp.json()
    habits = data["habits"]
    by_id = {h["id"]: h for h in habits}

    for item in habits:
        assert set(item.keys()) == expected_keys

    assert by_id[clean_id]["display_badge"] == "12d"
    assert by_id[clean_id]["completed_today"] is True
    assert by_id[clean_id]["current_streak"] == 12

    assert by_id[rated_id]["display_badge"] == "4/5"
    assert by_id[rated_id]["completed_today"] is True

    assert by_id[unrated_id]["display_badge"] == "–/5"
    assert by_id[unrated_id]["completed_today"] is False

    assert data["today_total"] == 3
    assert data["today_completed"] == 2
    assert data["remaining_count"] == 1


def test_widget_summary_top_streak_unit_comparison(client: TestClient) -> None:
    """Widget summary compares active streaks by day-equivalent (2w > 10d) and emits top_streak_unit."""
    from datetime import timedelta

    today = date(2026, 11, 28)
    today_str = today.isoformat()

    expected_keys = {
        "id",
        "name",
        "emoji",
        "color",
        "habit_type",
        "completed_today",
        "current_streak",
        "streak_unit",
        "display_badge",
        "book_range_label",
        "pages_read",
        "total_pages",
        "is_finished",
    }

    sched_id = client.post(
        "/api/habits",
        params={"today": today_str},
        json={
            "name": "Gym Weekly",
            "habit_type": "scheduled",
            "target_per_week": 1,
        },
    ).json()["id"]

    pos_id = client.post(
        "/api/habits",
        params={"today": today_str},
        json={
            "name": "Daily Walk",
            "habit_type": "positive",
        },
    ).json()["id"]

    # Scheduled habit: 2 consecutive met weeks (current week + previous week = 2w = 14 day-eq).
    for d_str in ("2026-11-18", "2026-11-25"):
        assert (
            client.post(
                "/api/logs",
                json={"habit_id": sched_id, "completed_date": d_str, "today": today_str},
            ).status_code
            == 200
        )

    # Positive habit: 10 consecutive days ending today (10d = 10 day-eq).
    for offset in range(10):
        d_str = (today - timedelta(days=offset)).isoformat()
        assert (
            client.post(
                "/api/logs",
                json={"habit_id": pos_id, "completed_date": d_str, "today": today_str},
            ).status_code
            == 200
        )

    resp = client.get("/api/widget/summary", params={"today": today_str})
    assert resp.status_code == 200
    data = resp.json()

    assert data["top_streak"] == 2
    assert data["top_streak_unit"] == "w"
    assert data["top_streak_habit"] == "Gym Weekly"
    assert len(data["habits"]) == 2
    for item in data["habits"]:
        assert set(item.keys()) == expected_keys


def test_export_import_round_trip(client: TestClient) -> None:
    """Full export -> modify/wipe -> import round-trip preserves categories and all habit_log_meta types."""
    today = "2026-11-28"

    cat_resp = client.post("/api/categories", json={"name": "Wellness", "label": "Daily Wellness"})
    assert cat_resp.status_code == 201

    counter_id = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Hydration",
            "category": "Wellness",
            "habit_type": "counter",
            "daily_target": 8,
            "step_size": 1,
            "unit_label": "glasses",
        },
    ).json()["id"]
    checklist_id = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Evening Routine",
            "category": "Wellness",
            "habit_type": "checklist",
            "checklist_items": ["Floss", "Stretch", "Read"],
        },
    ).json()["id"]
    clean_id = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "No Soda",
            "category": "Health",
            "habit_type": "clean_streak",
            "start_date": "2026-11-20",
        },
    ).json()["id"]
    rating_id = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Mood",
            "category": "Mindset",
            "habit_type": "rating",
            "low_label": "Low",
            "high_label": "High",
        },
    ).json()["id"]

    client.post(f"/api/habits/{counter_id}/counter", json={"date": today, "today": today, "value": 8})
    client.post(
        f"/api/habits/{checklist_id}/checklist",
        json={"date": today, "today": today, "checked_indices": [0, 2]},
    )
    client.post(
        f"/api/habits/{clean_id}/slip",
        json={"date": "2026-11-25", "today": today, "is_slip": True, "note": "Party"},
    )
    client.post(f"/api/habits/{rating_id}/rating", json={"date": today, "today": today, "value": 5})

    exported = client.get("/api/export").json()
    assert exported["schema_version"] == 1
    assert len(exported["categories"]) == 4
    assert len(exported["habits"]) == 4
    assert len(exported["habit_log_meta"]) == 4
    assert "medal_history" in exported
    assert exported["medal_history"] == []

    # Wipe DB completely via direct SQL before importing.
    conn = get_connection()
    try:
        conn.execute("DELETE FROM medal_history")
        conn.execute("DELETE FROM habit_log_meta")
        conn.execute("DELETE FROM completions")
        conn.execute("DELETE FROM habits")
        conn.execute("DELETE FROM categories")
        conn.commit()
    finally:
        conn.close()

    assert client.get("/api/habits", params={"today": today}).json() == []
    assert client.get("/api/categories").json() == []

    imp = client.post("/api/import", json=exported)
    assert imp.status_code == 200
    assert imp.json() == {
        "schema_version": 1,
        "categories_imported": 4,
        "habits_imported": 4,
        "completions_imported": 2,
        "habit_log_meta_imported": 4,
        "medal_history_imported": 0,
    }

    cats = client.get("/api/categories").json()
    assert any(c["name"] == "Wellness" and c["label"] == "Daily Wellness" for c in cats)

    restored = {
        h["id"]: h for h in client.get("/api/habits", params={"today": today}).json()
    }
    assert restored[counter_id]["today_value"] == 8.0
    assert restored[counter_id]["completed_dates"] == [today]
    assert restored[checklist_id]["today_checked_indices"] == [0, 2]
    assert restored[clean_id]["slip_dates"] == ["2026-11-25"]
    assert restored[clean_id]["slip_notes"] == {"2026-11-25": "Party"}
    assert restored[rating_id]["today_rating"] == 5
    assert restored[rating_id]["completed_dates"] == [today]


def test_import_atomic_rollback_on_invalid_payload(client: TestClient) -> None:
    """Invalid POST /api/import payloads fail with 400 and leave existing DB records untouched."""
    hid = client.post("/api/habits", json={"name": "Keep Me"}).json()["id"]
    client.post(
        "/api/logs",
        json={"habit_id": hid, "completed_date": "2026-11-27", "today": "2026-11-27"},
    )

    # Unsupported schema_version -> 400.
    bad_ver = client.post(
        "/api/import",
        json={
            "schema_version": 99,
            "categories": [],
            "habits": [],
            "completions": [],
            "habit_log_meta": [],
        },
    )
    assert bad_ver.status_code == 400

    # Broken foreign key habit_id -> 400 + atomic rollback.
    bad_fk = client.post(
        "/api/import",
        json={
            "schema_version": 1,
            "categories": [{"id": 1, "name": "Health", "label": "Health"}],
            "habits": [{"id": 1, "name": "Replaced"}],
            "completions": [{"habit_id": 99999, "completed_date": "2026-11-27"}],
            "habit_log_meta": [],
        },
    )
    assert bad_fk.status_code == 400

    # Existing record must remain 100% intact.
    habits = client.get("/api/habits", params={"today": "2026-11-27"}).json()
    assert len(habits) == 1
    assert habits[0]["id"] == hid
    assert habits[0]["name"] == "Keep Me"
    assert habits[0]["completed_dates"] == ["2026-11-27"]


def test_stats_parity_scheduled_and_clean_streak(client: TestClient) -> None:
    """GET /api/stats matches scheduled weekly streaks and clean_streak daily completion parity."""
    # Week of Mon 2026-11-23 .. Sun 2026-11-29; today = Fri 2026-11-27.
    today = "2026-11-27"

    sched_id = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Gym",
            "category": "Health",
            "habit_type": "scheduled",
            "target_per_week": 2,
        },
    ).json()["id"]
    # Meet target in prev week (2026-11-16..22) and current week (2026-11-23..29).
    for d in ("2026-11-16", "2026-11-19", "2026-11-23", "2026-11-25"):
        client.post(
            "/api/logs",
            json={"habit_id": sched_id, "completed_date": d, "today": today},
        )

    clean_id = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "No Sugar",
            "category": "Health",
            "habit_type": "clean_streak",
            "start_date": "2026-11-23",
        },
    ).json()["id"]
    # Log a slip on Wed 2026-11-25 (clean on Mon, Tue, Thu, Fri).
    client.post(
        f"/api/habits/{clean_id}/slip",
        json={"date": "2026-11-25", "today": today, "is_slip": True, "note": "Cookie"},
    )

    stats = client.get("/api/stats", params={"today": today, "week_offset": 0}).json()
    widget = client.get("/api/widget/summary", params={"today": today}).json()

    # Parity on today_completed: scheduled not checked today, clean_streak is clean today -> 1/2.
    assert stats["today_total"] == widget["today_total"] == 2
    assert stats["today_completed"] == widget["today_completed"] == 1

    # Daily rates (2026-11-23 Mon .. 2026-11-27 Fri):
    by_date = {d["date"]: d for d in stats["daily_rates"]}
    # Mon: sched checked + clean -> 2/2 (100%)
    assert by_date["2026-11-23"]["completed_count"] == 2
    # Tue: sched unchecked + clean -> 1/2 (50%)
    assert by_date["2026-11-24"]["completed_count"] == 1
    # Wed: sched checked + slip -> 1/2 (50%)
    assert by_date["2026-11-25"]["completed_count"] == 1
    # Thu: sched unchecked + clean -> 1/2 (50%)
    assert by_date["2026-11-26"]["completed_count"] == 1
    # Fri (today): sched unchecked + clean -> 1/2 (50%)
    assert by_date["2026-11-27"]["completed_count"] == 1
    # Sat (future): 0/2
    assert by_date["2026-11-28"]["completed_count"] == 0

    # Scheduled weekly streak = 2 (prev + current week), clean_streak = 2 (Thu + Fri), best = 2.
    streaks_by_id = {item["id"]: item for item in stats["habit_streaks"]}
    assert streaks_by_id[sched_id]["current_streak"] == 2
    assert streaks_by_id[sched_id]["best_streak"] == 2
    assert streaks_by_id[clean_id]["current_streak"] == 2
    assert streaks_by_id[clean_id]["best_streak"] == 2
    assert stats["top_active_streak"] == 2
    assert stats["top_best_streak"] == 2


def test_reminders_empty_db_and_invalid_date(client: TestClient) -> None:
    """GET /api/reminders returns empty state with no-cache headers and validates today."""
    resp = client.get("/api/reminders", params={"today": "2026-11-28"})
    assert resp.status_code == 200
    assert resp.headers.get("cache-control") == "no-store, no-cache, must-revalidate"
    assert resp.headers.get("pragma") == "no-cache"
    assert resp.headers.get("expires") == "0"
    assert resp.json() == {
        "date": "2026-11-28",
        "remaining_count": 0,
        "due_habits": [],
        "message": "All caught up for today!",
    }

    bad = client.get("/api/reminders", params={"today": "bad"})
    assert bad.status_code == 400


def test_reminders_filters_and_badges(client: TestClient) -> None:
    """GET /api/reminders excludes completed and clean_streak habits and formats badges/messages."""
    today = "2026-11-28"

    done_pos = client.post(
        "/api/habits", params={"today": today}, json={"name": "Stretch", "emoji": "🧘"}
    ).json()["id"]
    client.post("/api/logs", json={"habit_id": done_pos, "completed_date": today, "today": today})

    done_rating = client.post(
        "/api/habits", params={"today": today}, json={"name": "Mood", "habit_type": "rating"}
    ).json()["id"]
    client.post(f"/api/habits/{done_rating}/rating", json={"date": today, "today": today, "value": 4})

    # clean_streak excluded even with zero slips.
    client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "No Sugar", "habit_type": "clean_streak", "start_date": "2026-11-20"},
    )

    due_pos = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Walk", "emoji": "🚶", "habit_type": "positive"},
    ).json()["id"]
    due_book = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Deep Work",
            "emoji": "📖",
            "habit_type": "book",
            "total_pages": 200,
            "pages_per_day": 20,
        },
    ).json()["id"]
    due_sched = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Gym", "emoji": "🏋️", "habit_type": "scheduled", "target_per_week": 3},
    ).json()["id"]
    due_counter = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Water", "emoji": "💧", "habit_type": "counter", "daily_target": 8},
    ).json()["id"]
    client.post(f"/api/habits/{due_counter}/counter", json={"date": today, "today": today, "value": 3})

    due_checklist = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Evening",
            "emoji": "🌙",
            "habit_type": "checklist",
            "checklist_items": ["Floss", "Journal"],
        },
    ).json()["id"]
    client.post(
        f"/api/habits/{due_checklist}/checklist",
        json={"date": today, "today": today, "toggle_index": 0},
    )

    # Give due_book a streak of 1 (yesterday) so deterministic sorting puts it first.
    client.post(
        "/api/logs",
        json={"habit_id": due_book, "completed_date": "2026-11-27", "today": today},
    )

    resp = client.get("/api/reminders", params={"today": today})
    assert resp.status_code == 200
    data = resp.json()
    assert data["date"] == today
    assert data["remaining_count"] == 5

    by_id = {h["id"]: h for h in data["due_habits"]}
    assert set(by_id.keys()) == {due_pos, due_book, due_sched, due_counter, due_checklist}
    assert by_id[due_pos]["display_badge"] is None
    assert by_id[due_book]["display_badge"] == "p. 21–40"
    assert by_id[due_sched]["display_badge"] == "0/3 wk"
    assert by_id[due_counter]["display_badge"] == "3/8"
    assert by_id[due_checklist]["display_badge"] == "1/2"

    # First item is due_book (streak=1), followed by remaining habits by id ASC.
    assert [h["id"] for h in data["due_habits"]] == [
        due_book,
        due_pos,
        due_sched,
        due_counter,
        due_checklist,
    ]
    assert data["message"] == "5 habits left: Deep Work, Walk, Gym..."

    # Single remaining habit message format.
    for hid in (due_book, due_sched):
        client.post("/api/logs", json={"habit_id": hid, "completed_date": today, "today": today})
    client.post(f"/api/habits/{due_counter}/counter", json={"date": today, "today": today, "value": 8})
    client.post(
        f"/api/habits/{due_checklist}/checklist",
        json={"date": today, "today": today, "toggle_index": 1},
    )
    single_resp = client.get("/api/reminders", params={"today": today}).json()
    assert single_resp["remaining_count"] == 1
    assert single_resp["message"] == "1 habit left: 🚶 Walk"


def test_time_slot_defaults_crud_and_validation(client: TestClient) -> None:
    """Habits default to time_slot='anytime'/sort_order=0 and validate TimeSlot literals."""
    today = "2026-12-25"
    default_resp = client.post("/api/habits", params={"today": today}, json={"name": "Hydrate"})
    assert default_resp.status_code == 201
    default_habit = default_resp.json()
    assert default_habit["time_slot"] == "anytime"
    assert default_habit["sort_order"] == 0

    morning_resp = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Run", "time_slot": "morning", "sort_order": 2},
    )
    assert morning_resp.status_code == 201
    assert morning_resp.json()["time_slot"] == "morning"
    assert morning_resp.json()["sort_order"] == 2

    bad_create = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Bad Slot", "time_slot": "midnight"},
    )
    assert bad_create.status_code == 422

    patch_ok = client.patch(
        f"/api/habits/{default_habit['id']}",
        params={"today": today},
        json={"time_slot": "evening", "sort_order": 5},
    )
    assert patch_ok.status_code == 200
    assert patch_ok.json()["time_slot"] == "evening"
    assert patch_ok.json()["sort_order"] == 5

    bad_patch = client.patch(
        f"/api/habits/{default_habit['id']}",
        params={"today": today},
        json={"time_slot": "brunch"},
    )
    assert bad_patch.status_code == 422


def test_reorder_habits_with_habit_ids_items_and_errors(client: TestClient) -> None:
    """POST /api/habits/reorder updates sort_order atomically and GET /api/habits respects it."""
    today = "2026-12-25"
    h1 = client.post("/api/habits", params={"today": today}, json={"name": "First"}).json()["id"]
    h2 = client.post("/api/habits", params={"today": today}, json={"name": "Second"}).json()["id"]
    h3 = client.post("/api/habits", params={"today": today}, json={"name": "Third"}).json()["id"]

    # Default tie-break order: sort_order ASC, id ASC
    initial_ids = [h["id"] for h in client.get("/api/habits", params={"today": today}).json()]
    assert initial_ids == [h1, h2, h3]

    # Reorder using habit_ids
    r1 = client.post("/api/habits/reorder", json={"habit_ids": [h3, h1, h2]})
    assert r1.status_code == 200
    assert r1.json() == {
        "updated": 3,
        "order": [
            {"id": h3, "sort_order": 0},
            {"id": h1, "sort_order": 1},
            {"id": h2, "sort_order": 2},
        ],
    }
    after_ids = [h["id"] for h in client.get("/api/habits", params={"today": today}).json()]
    assert after_ids == [h3, h1, h2]

    # Reorder using explicit items
    r2 = client.post(
        "/api/habits/reorder",
        json={
            "items": [
                {"habit_id": h2, "sort_order": 1},
                {"habit_id": h3, "sort_order": 2},
                {"habit_id": h1, "sort_order": 3},
            ]
        },
    )
    assert r2.status_code == 200
    assert r2.json()["updated"] == 3
    after_items_ids = [h["id"] for h in client.get("/api/habits", params={"today": today}).json()]
    assert after_items_ids == [h2, h3, h1]

    # Invalid payloads -> 422
    assert client.post("/api/habits/reorder", json={}).status_code == 422
    assert client.post("/api/habits/reorder", json={"habit_ids": []}).status_code == 422
    assert client.post("/api/habits/reorder", json={"items": []}).status_code == 422
    assert (
        client.post(
            "/api/habits/reorder",
            json={"habit_ids": [h1], "items": [{"habit_id": h1, "sort_order": 0}]},
        ).status_code
        == 422
    )

    # Unknown habit id -> 404 and rollback leaves previous order intact
    bad_reorder = client.post(
        "/api/habits/reorder",
        json={
            "items": [
                {"habit_id": h1, "sort_order": 0},
                {"habit_id": 999999, "sort_order": 1},
            ]
        },
    )
    assert bad_reorder.status_code == 404
    unchanged_ids = [h["id"] for h in client.get("/api/habits", params={"today": today}).json()]
    assert unchanged_ids == [h2, h3, h1]


def test_export_import_preserves_time_slot_and_sort_order(client: TestClient) -> None:
    """Export/import preserves time_slot & sort_order and defaults missing legacy fields."""
    today = "2026-12-25"
    client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Stretch", "time_slot": "morning", "sort_order": 1},
    )
    client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Journal", "time_slot": "evening", "sort_order": 3},
    )

    exported = client.get("/api/export").json()
    assert exported["habits"][0]["time_slot"] == "morning"
    assert exported["habits"][0]["sort_order"] == 1
    assert exported["habits"][1]["time_slot"] == "evening"
    assert exported["habits"][1]["sort_order"] == 3

    imp = client.post("/api/import", json=exported)
    assert imp.status_code == 200
    habits = client.get("/api/habits", params={"today": today}).json()
    assert [(h["name"], h["time_slot"], h["sort_order"]) for h in habits] == [
        ("Stretch", "morning", 1),
        ("Journal", "evening", 3),
    ]

    # Legacy backup missing time_slot / sort_order defaults safely to 'anytime' / 0
    legacy_payload = {
        "schema_version": 1,
        "categories": [{"name": "Health", "label": "Health"}],
        "habits": [{"name": "Legacy Walk", "category": "Health", "habit_type": "positive"}],
        "completions": [],
        "habit_log_meta": [],
    }
    imp_legacy = client.post("/api/import", json=legacy_payload)
    assert imp_legacy.status_code == 200
    legacy_habits = client.get("/api/habits", params={"today": today}).json()
    assert legacy_habits[0]["time_slot"] == "anytime"
    assert legacy_habits[0]["sort_order"] == 0


def test_idempotent_migration_adds_time_slot_and_sort_order(tmp_path) -> None:
    """init_db() migrates a legacy habits table without dropping existing rows."""
    import sqlite3
    from backend.database import init_db

    db_file = tmp_path / "legacy.db"
    conn = sqlite3.connect(str(db_file))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE habits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'Health',
            emoji TEXT NOT NULL DEFAULT '🎯',
            color TEXT NOT NULL DEFAULT 'indigo',
            target_per_week INTEGER NOT NULL DEFAULT 7,
            created_at TEXT NOT NULL,
            archived_at TEXT
        )
        """
    )
    conn.execute(
        "INSERT INTO habits (name, created_at) VALUES ('Old Habit', '2026-01-01T00:00:00')"
    )
    conn.commit()

    init_db(conn)
    row = conn.execute("SELECT name, time_slot, sort_order FROM habits").fetchone()
    conn.close()
    assert row["name"] == "Old Habit"
    assert row["time_slot"] == "anytime"
    assert row["sort_order"] == 0


def test_rest_day_toggle_validation_and_persistence(client: TestClient) -> None:
    """POST /api/habits/{id}/rest-day validates inputs, persists, and bridges streaks."""
    today = "2026-12-25"
    hid = client.post("/api/habits", json={"name": "Stretch"}, params={"today": today}).json()["id"]

    # Mon-Wed done, Thu rested, Fri done -> 4-day streak
    for d in ("2026-12-21", "2026-12-22", "2026-12-23", "2026-12-25"):
        assert client.post(
            "/api/logs",
            json={"habit_id": hid, "completed_date": d, "today": today},
        ).status_code == 200

    # Validation errors: future date 400, invalid date 400, missing habit 404
    assert client.post(
        f"/api/habits/{hid}/rest-day",
        json={"date": "2026-12-26", "active": True, "today": today},
    ).status_code == 400
    assert client.post(
        f"/api/habits/{hid}/rest-day",
        json={"date": "not-a-date", "active": True, "today": today},
    ).status_code == 400
    assert client.post(
        "/api/habits/99999/rest-day",
        json={"date": today, "active": True, "today": today},
    ).status_code == 404

    # Toggle rest day ON for Thu 2026-12-24
    on_resp = client.post(
        f"/api/habits/{hid}/rest-day",
        json={"date": "2026-12-24", "active": True, "today": today},
    )
    assert on_resp.status_code == 200
    on_data = on_resp.json()
    assert on_data["active"] is True
    assert on_data["rest_dates"] == ["2026-12-24"]
    assert on_data["current_streak"] == 4
    assert on_data["best_streak"] == 4

    # Persists on GET /api/habits
    listed = client.get("/api/habits", params={"today": today}).json()
    assert listed[0]["rest_dates"] == ["2026-12-24"]
    assert listed[0]["today_is_rest"] is False
    assert listed[0]["current_streak"] == 4

    # Toggle rest day OFF for Thu 2026-12-24 -> streak drops to 1
    off_resp = client.post(
        f"/api/habits/{hid}/rest-day",
        json={"date": "2026-12-24", "active": False, "today": today},
    )
    assert off_resp.status_code == 200
    off_data = off_resp.json()
    assert off_data["active"] is False
    assert off_data["rest_dates"] == []
    assert off_data["current_streak"] == 1
    assert off_data["best_streak"] == 3

    # Archived habit returns 404
    assert client.delete(f"/api/habits/{hid}").status_code == 200
    assert client.post(
        f"/api/habits/{hid}/rest-day",
        json={"date": today, "active": True, "today": today},
    ).status_code == 404


def test_rest_day_meta_merge_safety(client: TestClient) -> None:
    """Rest day flag merges cleanly with checklist, rating, and clean_streak metadata."""
    today = "2026-12-25"
    chk_id = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "AM Routine", "habit_type": "checklist", "checklist_items": ["Bed", "Water"]},
    ).json()["id"]
    rate_id = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Mood", "habit_type": "rating"},
    ).json()["id"]
    clean_id = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "No Sugar", "habit_type": "clean_streak", "start_date": "2026-12-20"},
    ).json()["id"]

    # Checklist: set rest day, then toggle item 0 -> rest_day must survive
    assert client.post(
        f"/api/habits/{chk_id}/rest-day",
        json={"date": today, "active": True, "today": today},
    ).status_code == 200
    assert client.post(
        f"/api/habits/{chk_id}/checklist",
        json={"date": today, "today": today, "toggle_index": 0},
    ).status_code == 200

    # Rating: set rating 4, set rest day, clear rating -> rest_day must survive
    assert client.post(
        f"/api/habits/{rate_id}/rating",
        json={"date": today, "today": today, "value": 4},
    ).status_code == 200
    assert client.post(
        f"/api/habits/{rate_id}/rest-day",
        json={"date": today, "active": True, "today": today},
    ).status_code == 200
    assert client.post(
        f"/api/habits/{rate_id}/rating",
        json={"date": today, "today": today, "value": None},
    ).status_code == 200

    # Clean streak: log slip with note, set rest day, clear slip -> rest_day must survive
    assert client.post(
        f"/api/habits/{clean_id}/slip",
        json={"date": today, "today": today, "is_slip": True, "note": "Dessert"},
    ).status_code == 200
    assert client.post(
        f"/api/habits/{clean_id}/rest-day",
        json={"date": today, "active": True, "today": today},
    ).status_code == 200
    assert client.post(
        f"/api/habits/{clean_id}/slip",
        json={"date": today, "today": today, "is_slip": False},
    ).status_code == 200

    by_id = {h["id"]: h for h in client.get("/api/habits", params={"today": today}).json()}
    assert by_id[chk_id]["today_is_rest"] is True
    assert by_id[chk_id]["today_checked_indices"] == [0]
    assert by_id[rate_id]["today_is_rest"] is True
    assert by_id[rate_id]["today_rating"] is None
    assert by_id[clean_id]["today_is_rest"] is True
    assert by_id[clean_id]["today_is_slip"] is False


def test_rest_day_neutral_in_stats_reminders_complete_all_and_widget(
    client: TestClient,
) -> None:
    """Rested habits today are excluded from denominators, reminders, complete-all, and show 'Rest' in widget."""
    today = "2026-12-25"
    h1 = client.post("/api/habits", json={"name": "Read"}, params={"today": today}).json()["id"]
    h2 = client.post("/api/habits", json={"name": "Run"}, params={"today": today}).json()["id"]

    # Complete h1 today, rest h2 today
    assert client.post(
        "/api/logs", json={"habit_id": h1, "completed_date": today, "today": today}
    ).status_code == 200
    assert client.post(
        f"/api/habits/{h2}/rest-day", json={"date": today, "active": True, "today": today}
    ).status_code == 200

    # /api/stats: today_total excludes rested h2 -> 1/1 (100%)
    stats = client.get("/api/stats", params={"today": today}).json()
    assert stats["today_completed"] == 1
    assert stats["today_total"] == 1
    assert stats["today_pct"] == 100

    # /api/reminders: skips rested h2 -> 0 remaining
    reminders = client.get("/api/reminders", params={"today": today}).json()
    assert reminders["remaining_count"] == 0
    assert reminders["due_habits"] == []

    # /api/logs/complete-all: skips rested h2 -> 0 added
    complete_all = client.post("/api/logs/complete-all", json={"today": today}).json()
    assert complete_all["added_count"] == 0

    # /api/widget/summary: WidgetHabitItem strictly locked at 13 keys, h2 shows "Rest", excluded from totals
    widget = client.get("/api/widget/summary", params={"today": today}).json()
    assert widget["today_completed"] == 1
    assert widget["today_total"] == 1
    assert widget["today_pct"] == 100
    assert widget["remaining_count"] == 0

    expected_keys = {
        "id",
        "name",
        "emoji",
        "color",
        "habit_type",
        "completed_today",
        "current_streak",
        "streak_unit",
        "display_badge",
        "book_range_label",
        "pages_read",
        "total_pages",
        "is_finished",
    }
    by_id = {item["id"]: item for item in widget["habits"]}
    assert set(by_id[h1].keys()) == expected_keys
    assert set(by_id[h2].keys()) == expected_keys
    assert by_id[h2]["display_badge"] == "Rest"


def test_export_import_medal_history_round_trip_and_legacy_backup(client: TestClient) -> None:
    """GET /api/export and POST /api/import round-trip medal_history and accept legacy backups without it."""
    today = "2026-11-28"
    hid = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Read Daily", "emoji": "📚", "color": "indigo"},
    ).json()["id"]

    # Build a 7-day streak so Spark (3) and Seed (7) are recorded in medal_history.
    for offset in range(7):
        d_str = (date(2026, 11, 28) - timedelta(days=offset)).isoformat()
        assert (
            client.post(
                "/api/logs",
                json={"habit_id": hid, "completed_date": d_str, "today": today},
            ).status_code
            == 200
        )

    badges_resp = client.get("/api/badges", params={"today": today})
    assert badges_resp.status_code == 200
    trophy_before = badges_resp.json()["trophy_room"]
    assert {m["tier_id"] for m in trophy_before} == {"spark", "seed"}

    exported = client.get("/api/export").json()
    assert len(exported["medal_history"]) == 2
    assert {m["tier_id"] for m in exported["medal_history"]} == {"spark", "seed"}

    # Wipe DB and round-trip import with medal_history.
    conn = get_connection()
    try:
        conn.execute("DELETE FROM medal_history")
        conn.execute("DELETE FROM habit_log_meta")
        conn.execute("DELETE FROM completions")
        conn.execute("DELETE FROM habits")
        conn.execute("DELETE FROM categories")
        conn.commit()
    finally:
        conn.close()

    imp = client.post("/api/import", json=exported)
    assert imp.status_code == 200
    assert imp.json()["medal_history_imported"] == 2

    re_exported = client.get("/api/export").json()
    assert len(re_exported["medal_history"]) == 2
    assert {(m["habit_id"], m["tier_id"], m["first_unlocked_at"], m["times_earned"]) for m in re_exported["medal_history"]} == {
        (m["habit_id"], m["tier_id"], m["first_unlocked_at"], m["times_earned"]) for m in exported["medal_history"]
    }

    # Backward compatibility: older backup JSON without medal_history key imports cleanly.
    legacy = dict(exported)
    legacy.pop("medal_history", None)
    imp_legacy = client.post("/api/import", json=legacy)
    assert imp_legacy.status_code == 200
    assert imp_legacy.json()["medal_history_imported"] == 0
    assert client.get("/api/export").json()["medal_history"] == []


def test_no_store_cache_headers_on_dynamic_read_endpoints(client: TestClient) -> None:
    """/api/badges, /api/widget/summary, /api/reminders, and /api/gcal/status return no-store headers."""
    for path in (
        "/api/badges",
        "/api/widget/summary",
        "/api/reminders",
        "/api/gcal/status",
    ):
        resp = client.get(path)
        assert resp.status_code == 200, path
        assert resp.headers.get("cache-control") == "no-store, no-cache, must-revalidate", path
        assert resp.headers.get("pragma") == "no-cache", path
        assert resp.headers.get("expires") == "0", path


def test_rest_day_all_lifecycle_parity_and_validation(client: TestClient) -> None:
    """POST /api/logs/rest-day-all toggles all active habits, skips archived, preserves meta, and keeps parity."""
    today = "2026-11-28"

    h_pos = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Morning Walk", "emoji": "🚶", "color": "emerald"},
    ).json()["id"]
    h_counter = client.post(
        "/api/habits",
        params={"today": today},
        json={
            "name": "Water",
            "emoji": "💧",
            "color": "sky",
            "habit_type": "counter",
            "daily_target": 8,
            "step_size": 1,
            "unit_label": "glasses",
        },
    ).json()["id"]
    h_archived = client.post(
        "/api/habits",
        params={"today": today},
        json={"name": "Old Habit", "emoji": "📦", "color": "slate"},
    ).json()["id"]

    # Seed counter value and an unrelated meta_json key on h_counter.
    c_resp = client.post(
        f"/api/habits/{h_counter}/counter",
        json={"date": today, "today": today, "value": 3},
    )
    assert c_resp.status_code == 200
    conn = get_connection()
    try:
        conn.execute(
            "UPDATE habit_log_meta SET meta_json = ? WHERE habit_id = ? AND log_date = ?",
            ('{"note": "halfway there"}', h_counter, today),
        )
        conn.commit()
    finally:
        conn.close()

    # Archive h_archived.
    assert client.delete(f"/api/habits/{h_archived}").status_code == 200

    # Invalid date format and future date return HTTP 400.
    assert (
        client.post(
            "/api/logs/rest-day-all",
            json={"date": "not-a-date", "active": True, "today": today},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/logs/rest-day-all",
            json={"date": "2026-11-29", "active": True, "today": today},
        ).status_code
        == 400
    )

    # Activate rest day for all active habits (skips archived).
    resp = client.post(
        "/api/logs/rest-day-all",
        json={"date": today, "active": True, "today": today},
    )
    assert resp.status_code == 200
    assert resp.json() == {"date": today, "active": True, "updated_count": 2}

    # Idempotent re-call with active=True returns updated_count == 0.
    resp_idem = client.post(
        "/api/logs/rest-day-all",
        json={"date": today, "active": True, "today": today},
    )
    assert resp_idem.status_code == 200
    assert resp_idem.json() == {"date": today, "active": True, "updated_count": 0}

    # Archived habit was untouched.
    conn = get_connection()
    try:
        arch_row = conn.execute(
            "SELECT * FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
            (h_archived, today),
        ).fetchone()
        assert arch_row is None
    finally:
        conn.close()

    # /api/badges reflects shielded visual state.
    badges = client.get("/api/badges", params={"today": today})
    assert badges.status_code == 200
    assert badges.json()["visual_state"]["status"] == "shielded"

    # /api/widget/summary stays locked at exactly 13 top-level keys and shows Rest.
    widget = client.get("/api/widget/summary", params={"today": today})
    assert widget.status_code == 200
    expected_keys = {
        "id",
        "name",
        "emoji",
        "color",
        "habit_type",
        "completed_today",
        "current_streak",
        "streak_unit",
        "display_badge",
        "book_range_label",
        "pages_read",
        "total_pages",
        "is_finished",
    }
    assert len(expected_keys) == 13
    by_id = {item["id"]: item for item in widget.json()["habits"]}
    assert set(by_id.keys()) == {h_pos, h_counter}
    for hid in (h_pos, h_counter):
        assert set(by_id[hid].keys()) == expected_keys
        assert by_id[hid]["display_badge"] == "Rest"

    # Clear rest day across all active habits; counter value and unrelated meta_json preserved.
    clear_resp = client.post(
        "/api/logs/rest-day-all",
        json={"date": today, "active": False, "today": today},
    )
    assert clear_resp.status_code == 200
    assert clear_resp.json() == {"date": today, "active": False, "updated_count": 2}

    clear_idem = client.post(
        "/api/logs/rest-day-all",
        json={"date": today, "active": False, "today": today},
    )
    assert clear_idem.status_code == 200
    assert clear_idem.json() == {"date": today, "active": False, "updated_count": 0}

    conn = get_connection()
    try:
        pos_meta = conn.execute(
            "SELECT * FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
            (h_pos, today),
        ).fetchone()
        assert pos_meta is None

        counter_meta = conn.execute(
            "SELECT value, meta_json FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
            (h_counter, today),
        ).fetchone()
        assert counter_meta is not None
        assert counter_meta["value"] == 3.0
        assert json.loads(counter_meta["meta_json"]) == {"note": "halfway there"}
    finally:
        conn.close()

