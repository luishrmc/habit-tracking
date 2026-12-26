"""Unit and API tests for the automaticity badge engine, decay math, comeback loop, and trophy endpoints."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from backend.badges import (
    TIER_LADDER,
    compute_visual_state,
    evaluate_habit_badge,
    infer_badge_theme,
    next_tier_for_value,
    select_featured_badges,
    summarize_badges,
    tier_for_value,
)

REF_DATE = date(2026, 11, 28)


def _date_range(end: date, count: int) -> list[str]:
    """Return `count` consecutive YYYY-MM-DD strings ending on `end`."""
    return [(end - timedelta(days=offset)).isoformat() for offset in range(count - 1, -1, -1)]


def test_all_eight_automaticity_tier_thresholds_and_metals() -> None:
    """All 8 automaticity tiers map exact thresholds, tier_ids, materials, and labels."""
    expected = [
        (3, "spark", "Iron", "Spark"),
        (7, "seed", "Bronze", "Seed"),
        (21, "momentum", "Copper", "Momentum"),
        (42, "groove", "Silver", "Groove"),
        (66, "automatic", "Gold", "Automatic"),
        (106, "cemented", "Platinum", "Cemented"),
        (180, "anchored", "Obsidian", "Anchored"),
        (254, "permanent", "Diamond", "Permanent"),
    ]
    assert len(TIER_LADDER) == 8
    assert tier_for_value(0) is None
    assert tier_for_value(2) is None

    for threshold, tier_id, material, label in expected:
        spec = tier_for_value(threshold)
        assert spec is not None
        assert (spec.tier_id, spec.material, spec.label, spec.threshold) == (
            tier_id,
            material,
            label,
            threshold,
        )
        # Just below threshold should not yet qualify for this tier.
        prev = tier_for_value(threshold - 1)
        assert prev is None or prev.tier_id != tier_id

    # Max tier reports no next tier and 100% progress.
    nxt, nxt_threshold, pct = next_tier_for_value(254)
    assert nxt is None
    assert nxt_threshold == 254
    assert pct == 100


@pytest.mark.parametrize(
    ("name", "emoji", "habit_type", "expected"),
    [
        ("Atomic Habits", "🎯", "book", "read"),
        ("Read 20 pages", "🎯", "positive", "read"),
        ("Evening study", "📖", "positive", "read"),
        ("Morning run", "🎯", "positive", "run"),
        ("Strength workout", "🏋️", "positive", "run"),
        ("Sleep by 11pm", "🎯", "positive", "sleep"),
        ("Lights out", "🌙", "positive", "sleep"),
        ("Floss teeth", "🎯", "positive", "hygiene"),
        ("Drink water", "💧", "positive", "hygiene"),
        ("Practice guitar", "🎸", "positive", "orbit"),
        ("Call mom", "📞", "positive", "orbit"),
    ],
)
def test_theme_keyword_mapping_and_orbit_fallback(
    name: str, emoji: str, habit_type: str, expected: str
) -> None:
    """Theme inference maps keywords/emojis deterministically with 'orbit' fallback."""
    assert infer_badge_theme(name, emoji, habit_type) == expected
    # Deterministic on repeated calls.
    assert infer_badge_theme(name, emoji, habit_type) == expected


def test_scheduled_habit_counts_completions_not_consecutive_days() -> None:
    """Scheduled habits measure total scheduled completions (unit='completions')."""
    # 7 non-consecutive dates spread across multiple weeks -> Bronze Seed (7 completions).
    scattered = [
        (REF_DATE - timedelta(days=offset)).isoformat()
        for offset in (0, 3, 6, 9, 12, 15, 18)
    ]
    badge = evaluate_habit_badge(
        habit_id=10,
        name="Gym Session",
        emoji="🏋️",
        color="emerald",
        habit_type="scheduled",
        completed_dates=scattered,
        ref_date=REF_DATE,
        weekly_target=2,
    )
    assert badge.unit == "completions"
    assert badge.current_value == 7
    assert badge.best_value == 7
    assert badge.tier_id == "seed"
    assert badge.material == "Bronze"
    assert badge.tier_label == "Seed"
    assert badge.state == "active"
    assert badge.missed_days == 0


def test_three_stage_decay_states_active_cracked_lost() -> None:
    """Decay transitions: 0 missed -> active, 1–2 missed -> cracked, 3+ missed -> lost (-1 tier)."""
    # Active: 21 consecutive days ending today -> Momentum (Copper).
    active = evaluate_habit_badge(
        habit_id=1,
        name="Read",
        emoji="📚",
        color="indigo",
        habit_type="positive",
        completed_dates=_date_range(REF_DATE, 21),
        ref_date=REF_DATE,
    )
    assert active.state == "active"
    assert active.missed_days == 0
    assert active.tier_id == "momentum"
    assert active.best_tier_id == "momentum"

    # Cracked (1 missed day): yesterday completed, today not completed yet.
    cracked_1 = evaluate_habit_badge(
        habit_id=2,
        name="Read",
        emoji="📚",
        color="indigo",
        habit_type="positive",
        completed_dates=_date_range(REF_DATE - timedelta(days=1), 21),
        ref_date=REF_DATE,
    )
    assert cracked_1.state == "cracked"
    assert cracked_1.missed_days == 1
    assert cracked_1.best_tier_id == "momentum"
    assert cracked_1.tier_id == "momentum"

    # Cracked (2 missed days): last completion 2 days ago.
    cracked_2 = evaluate_habit_badge(
        habit_id=3,
        name="Read",
        emoji="📚",
        color="indigo",
        habit_type="positive",
        completed_dates=_date_range(REF_DATE - timedelta(days=2), 21),
        ref_date=REF_DATE,
    )
    assert cracked_2.state == "cracked"
    assert cracked_2.missed_days == 2
    assert cracked_2.best_tier_id == "momentum"
    # Raw current streak is 0 after missing yesterday, so fallback keeps best_tier while cracked.
    assert cracked_2.tier_id == "momentum"

    # Lost (3 missed non-rest days): drops 1 tier (momentum -> seed), preserves best_tier.
    lost = evaluate_habit_badge(
        habit_id=4,
        name="Read",
        emoji="📚",
        color="indigo",
        habit_type="positive",
        completed_dates=_date_range(REF_DATE - timedelta(days=3), 21),
        ref_date=REF_DATE,
    )
    assert lost.state == "lost"
    assert lost.missed_days == 3
    assert lost.best_tier_id == "momentum"
    assert lost.tier_id == "seed"
    assert lost.material == "Bronze"

    # Lost from lowest tier (spark) goes dormant (tier_id=None) while preserving best_tier.
    lost_spark = evaluate_habit_badge(
        habit_id=5,
        name="Stretch",
        emoji="🧘",
        color="emerald",
        habit_type="positive",
        completed_dates=_date_range(REF_DATE - timedelta(days=3), 3),
        ref_date=REF_DATE,
    )
    assert lost_spark.state == "lost"
    assert lost_spark.best_tier_id == "spark"
    assert lost_spark.tier_id is None


def test_comeback_progress_recovery_after_lost_break() -> None:
    """Completing 1..3 consecutive days after a >=3 missed-day break advances comeback_progress."""
    # Prior 7-day run ending 10 days ago -> best_tier = seed.
    prior_run = _date_range(REF_DATE - timedelta(days=10), 7)

    for recovery_days in (1, 2, 3):
        new_run = _date_range(REF_DATE, recovery_days)
        badge = evaluate_habit_badge(
            habit_id=1,
            name="Walk",
            emoji="🚶",
            color="sky",
            habit_type="positive",
            completed_dates=prior_run + new_run,
            ref_date=REF_DATE,
        )
        assert badge.state == "active"
        assert badge.best_tier_id == "seed"
        assert badge.current_value == recovery_days
        assert badge.comeback_progress == recovery_days

    # Day 4 clears comeback pin.
    day4 = evaluate_habit_badge(
        habit_id=1,
        name="Walk",
        emoji="🚶",
        color="sky",
        habit_type="positive",
        completed_dates=prior_run + _date_range(REF_DATE, 4),
        ref_date=REF_DATE,
    )
    assert day4.comeback_progress == 0


def test_rest_day_neutrality_and_shielded_visual_state() -> None:
    """Rest days never trigger decay, never break streaks, and produce 'shielded' visual state."""
    # Last completed 4 days ago, but all 4 intervening days including today are rest days.
    completed = _date_range(REF_DATE - timedelta(days=4), 7)
    rest_days = _date_range(REF_DATE, 4)

    badge = evaluate_habit_badge(
        habit_id=1,
        name="Run",
        emoji="🏃",
        color="emerald",
        habit_type="positive",
        completed_dates=completed,
        rest_dates=rest_days,
        ref_date=REF_DATE,
    )
    assert badge.is_rest_today is True
    assert badge.missed_days == 0
    assert badge.state == "active"
    assert badge.current_value == 7
    assert badge.tier_id == "seed"

    # Visual state is 'shielded' when all active habits are rested today (today_total == 0).
    vis = compute_visual_state(
        badges=[badge],
        today_completed=0,
        today_total=0,
        rested_today_count=1,
    )
    assert vis.status == "shielded"
    assert vis.missed_days == 0
    assert vis.completion_ratio_today == 1.0


def test_future_dates_ignored_in_badge_evaluation() -> None:
    """Future completion dates (> ref_date) are ignored by the badge engine."""
    future = [(REF_DATE + timedelta(days=i)).isoformat() for i in range(1, 10)]
    badge = evaluate_habit_badge(
        habit_id=1,
        name="Read",
        emoji="📚",
        color="indigo",
        habit_type="positive",
        completed_dates=future,
        ref_date=REF_DATE,
    )
    assert badge.current_value == 0
    assert badge.best_value == 0
    assert badge.tier_id is None
    assert badge.state == "active"


def test_summary_and_featured_badges_ordering() -> None:
    """summarize_badges and select_featured_badges compute accurate counts and top-4 ranking."""
    badges = [
        evaluate_habit_badge(
            habit_id=i,
            name=f"Habit {i}",
            emoji="🎯",
            color="indigo",
            habit_type="positive",
            completed_dates=_date_range(REF_DATE, days),
            ref_date=REF_DATE,
        )
        for i, days in enumerate((0, 3, 7, 21, 42), start=1)
    ]
    summary = summarize_badges(badges)
    assert summary.total_habits == 5
    assert summary.earned_count == 4
    assert summary.active_count == 5
    assert summary.cracked_count == 0
    assert summary.lost_count == 0
    assert summary.highest_tier_id == "groove"
    assert summary.highest_material == "Silver"

    featured = select_featured_badges(badges, limit=4)
    assert [b.tier_id for b in featured] == ["groove", "momentum", "seed", "spark"]


def test_api_badges_and_widget_summary_contract(client: TestClient) -> None:
    """GET /api/badges and GET /api/widget/summary return valid headers, visual_state, and 13-key habits."""
    today_str = REF_DATE.isoformat()
    created_ids: list[int] = []
    for idx in range(5):
        resp = client.post(
            "/api/habits",
            params={"today": today_str},
            json={
                "name": f"Read Book {idx + 1}",
                "category": "Growth",
                "emoji": "📚",
                "color": "indigo",
            },
        )
        assert resp.status_code == 201
        created_ids.append(resp.json()["id"])

    # Give the first habit a 7-day streak (Bronze Seed), others 3-day streaks (Iron Spark).
    for offset in range(7):
        d_str = (REF_DATE - timedelta(days=offset)).isoformat()
        client.post(
            "/api/logs",
            json={"habit_id": created_ids[0], "completed_date": d_str, "today": today_str},
        )
    for hid in created_ids[1:]:
        for offset in range(3):
            d_str = (REF_DATE - timedelta(days=offset)).isoformat()
            client.post(
                "/api/logs",
                json={"habit_id": hid, "completed_date": d_str, "today": today_str},
            )

    badges_resp = client.get("/api/badges", params={"today": today_str})
    assert badges_resp.status_code == 200
    assert badges_resp.headers.get("cache-control") == "no-store, no-cache, must-revalidate"
    bdata = badges_resp.json()
    assert bdata["date"] == today_str
    assert bdata["visual_state"]["status"] == "thriving"
    assert bdata["summary"]["total_habits"] == 5
    assert bdata["summary"]["earned_count"] == 5
    assert bdata["summary"]["highest_tier_id"] == "seed"
    assert len(bdata["badges"]) == 5
    by_id = {b["habit_id"]: b for b in bdata["badges"]}
    assert by_id[created_ids[0]]["tier_id"] == "seed"
    assert by_id[created_ids[0]]["theme"] == "read"
    assert by_id[created_ids[1]]["tier_id"] == "spark"

    # /api/widget/summary contract: no-cache headers, visual_state, featured_badges <= 4,
    # and every WidgetHabitItem strictly locked to exactly 13 keys.
    widget_resp = client.get("/api/widget/summary", params={"today": today_str})
    assert widget_resp.status_code == 200
    assert widget_resp.headers.get("cache-control") == "no-store, no-cache, must-revalidate"
    wdata = widget_resp.json()
    assert wdata["visual_state"]["status"] == "thriving"
    assert len(wdata["featured_badges"]) == 4
    assert wdata["featured_badges"][0]["habit_id"] == created_ids[0]
    assert len(wdata["habits"]) == 5
    for item in wdata["habits"]:
        assert len(item) == 13


def test_medal_history_idempotent_across_repeated_reads(client: TestClient) -> None:
    """Repeated GET /api/badges calls preserve first_unlocked_at and never inflate times_earned."""
    first_day = "2026-11-28"
    later_day = "2026-11-29"
    hid = client.post(
        "/api/habits",
        params={"today": first_day},
        json={"name": "Morning Run", "category": "Health", "emoji": "🏃", "color": "emerald"},
    ).json()["id"]

    # Build a 7-day streak ending 2026-11-28 -> spark (3) and seed (7).
    for d_str in _date_range(date(2026, 11, 28), 7):
        assert (
            client.post(
                "/api/logs",
                json={"habit_id": hid, "completed_date": d_str, "today": first_day},
            ).status_code
            == 200
        )

    first = client.get("/api/badges", params={"today": first_day})
    assert first.status_code == 200
    trophy_1 = {m["tier_id"]: m for m in first.json()["trophy_room"]}
    assert set(trophy_1.keys()) == {"spark", "seed"}
    assert trophy_1["spark"]["first_unlocked_at"] == first_day
    assert trophy_1["spark"]["times_earned"] == 1
    assert trophy_1["seed"]["first_unlocked_at"] == first_day
    assert trophy_1["seed"]["times_earned"] == 1

    # Repeat read on the same day AND on the next day.
    second = client.get("/api/badges", params={"today": first_day})
    assert second.status_code == 200
    third = client.get("/api/badges", params={"today": later_day})
    assert third.status_code == 200
    trophy_3 = {m["tier_id"]: m for m in third.json()["trophy_room"]}
    assert set(trophy_3.keys()) == {"spark", "seed"}
    assert trophy_3["spark"]["first_unlocked_at"] == first_day
    assert trophy_3["spark"]["times_earned"] == 1
    assert trophy_3["seed"]["first_unlocked_at"] == first_day
    assert trophy_3["seed"]["times_earned"] == 1


def test_comeback_pin_recorded_after_lost_cycle(client: TestClient) -> None:
    """Completing 3 consecutive days after a >=3 missed-day gap records a comeback pin in trophy_room."""
    today_str = REF_DATE.isoformat()
    hid = client.post(
        "/api/habits",
        params={"today": today_str},
        json={"name": "Evening Walk", "category": "Health", "emoji": "🚶", "color": "sky"},
    ).json()["id"]

    # Prior 7-day run ending 10 days ago, then 3-day comeback run ending today.
    prior_run = _date_range(REF_DATE - timedelta(days=10), 7)
    comeback_run = _date_range(REF_DATE, 3)
    for d_str in prior_run + comeback_run:
        assert (
            client.post(
                "/api/logs",
                json={"habit_id": hid, "completed_date": d_str, "today": today_str},
            ).status_code
            == 200
        )

    resp = client.get("/api/badges", params={"today": today_str})
    assert resp.status_code == 200
    data = resp.json()
    badge = next(b for b in data["badges"] if b["habit_id"] == hid)
    assert badge["comeback_progress"] == 3

    trophy_by_tier = {m["tier_id"]: m for m in data["trophy_room"] if m["habit_id"] == hid}
    assert "comeback" in trophy_by_tier
    assert trophy_by_tier["comeback"]["material"] == "Comeback"
    assert trophy_by_tier["comeback"]["threshold"] == 3
    assert trophy_by_tier["comeback"]["times_earned"] == 1
    assert trophy_by_tier["comeback"]["first_unlocked_at"] == today_str
    assert trophy_by_tier["comeback"]["is_archived_habit"] is False


def test_archived_habit_medals_remain_visible_in_trophy_room(client: TestClient) -> None:
    """Soft-archiving a habit keeps its earned medals visible with is_archived_habit=True."""
    today_str = REF_DATE.isoformat()
    hid = client.post(
        "/api/habits",
        params={"today": today_str},
        json={"name": "Floss Daily", "category": "Health", "emoji": "🪥", "color": "emerald"},
    ).json()["id"]

    for d_str in _date_range(REF_DATE, 3):
        assert (
            client.post(
                "/api/logs",
                json={"habit_id": hid, "completed_date": d_str, "today": today_str},
            ).status_code
            == 200
        )

    before = client.get("/api/badges", params={"today": today_str}).json()
    assert len(before["trophy_room"]) == 1
    assert before["trophy_room"][0]["habit_id"] == hid
    assert before["trophy_room"][0]["is_archived_habit"] is False

    # Soft-archive the habit.
    assert client.delete(f"/api/habits/{hid}").status_code == 200

    after = client.get("/api/badges", params={"today": today_str}).json()
    assert after["badges"] == []
    assert len(after["trophy_room"]) == 1
    medal = after["trophy_room"][0]
    assert medal["habit_id"] == hid
    assert medal["habit_name"] == "Floss Daily"
    assert medal["tier_id"] == "spark"
    assert medal["is_archived_habit"] is True
