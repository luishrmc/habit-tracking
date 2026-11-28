"""Unit tests for streak continuity, yesterday grace period, and Monday week bounds."""

from __future__ import annotations

from datetime import date

import pytest

from backend.models import (
    calculate_focus_streaks,
    calculate_limit_streaks,
    calculate_streaks,
    domain_matches,
    evaluate_limit_completed_dates,
    get_month_dates,
    get_week_dates,
    normalize_domain,
    parse_local_date,
    prorate_monthly_target,
)


def test_empty_completions_returns_zero_streaks() -> None:
    """No logged dates yields 0 current and 0 best streak."""
    result = calculate_streaks([], reference_date=date(2026, 11, 27))
    assert result.current == 0
    assert result.best == 0


def test_consecutive_chain_ending_today() -> None:
    """Consecutive days ending on today produce matching current and best streaks."""
    dates = ["2026-11-25", "2026-11-26", "2026-11-27"]
    result = calculate_streaks(dates, reference_date=date(2026, 11, 27))
    assert result.current == 3
    assert result.best == 3


def test_yesterday_grace_period_keeps_active_streak() -> None:
    """An unlogged today still preserves the active streak if yesterday was logged."""
    dates = ["2026-11-24", "2026-11-25", "2026-11-26"]
    result = calculate_streaks(dates, reference_date=date(2026, 11, 27))
    assert result.current == 3
    assert result.best == 3


def test_broken_streak_resets_current_but_keeps_best() -> None:
    """A gap of two or more days before today resets current streak to 0."""
    dates = ["2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-25"]
    result = calculate_streaks(dates, reference_date=date(2026, 11, 27))
    assert result.current == 0
    assert result.best == 4


def test_duplicate_and_unsorted_dates_are_deduplicated() -> None:
    """Duplicate and out-of-order date strings do not inflate streak counts."""
    dates = ["2026-11-27", "2026-11-25", "2026-11-26", "2026-11-26", "2026-11-27"]
    result = calculate_streaks(dates, reference_date=date(2026, 11, 27))
    assert result.current == 3
    assert result.best == 3


def test_future_dates_are_ignored_in_streak_calculation() -> None:
    """Dates after reference_date are excluded from streak calculations."""
    dates = ["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]
    result = calculate_streaks(dates, reference_date=date(2026, 11, 27))
    assert result.current == 2
    assert result.best == 2


def test_get_week_dates_starts_on_monday() -> None:
    """Weeks always span Monday through Sunday for any day in the week."""
    # 2026-11-27 is a Friday; Monday is 2026-11-23, Sunday is 2026-11-29.
    current_week = get_week_dates(date(2026, 11, 27), week_offset=0)
    assert len(current_week) == 7
    assert current_week[0] == date(2026, 11, 23)
    assert current_week[-1] == date(2026, 11, 29)

    # Previous week offset shifts back 7 days.
    prev_week = get_week_dates(date(2026, 11, 27), week_offset=-1)
    assert prev_week[0] == date(2026, 11, 16)
    assert prev_week[-1] == date(2026, 11, 22)


def test_parse_local_date_rejects_invalid_format() -> None:
    """Invalid date strings raise ValueError."""
    with pytest.raises(ValueError):
        parse_local_date("27-11-2026")


def test_get_month_dates_and_year_rollover() -> None:
    """get_month_dates returns all calendar days and handles year/leap-year boundaries."""
    nov_days = get_month_dates(date(2026, 11, 28), month_offset=0)
    assert len(nov_days) == 30
    assert nov_days[0] == date(2026, 11, 1)
    assert nov_days[-1] == date(2026, 11, 30)

    dec_prev_year = get_month_dates(date(2026, 1, 15), month_offset=-1)
    assert len(dec_prev_year) == 31
    assert dec_prev_year[0] == date(2025, 12, 1)
    assert dec_prev_year[-1] == date(2025, 12, 31)

    feb_leap = get_month_dates(date(2024, 3, 10), month_offset=-1)
    assert len(feb_leap) == 29
    assert feb_leap[-1] == date(2024, 2, 29)


def test_prorate_monthly_target() -> None:
    """Weekly habit targets scale proportionally to the month length."""
    assert prorate_monthly_target(7, 30) == 30
    assert prorate_monthly_target(7, 31) == 31
    assert prorate_monthly_target(3, 30) == 13


def test_domain_matches_and_normalize() -> None:
    """normalize_domain strips scheme/www/port and domain_matches supports subdomains."""
    assert normalize_domain("https://www.YouTube.com/watch?v=1") == "youtube.com"
    assert domain_matches("m.youtube.com", "youtube.com") is True
    assert domain_matches("youtube.com", "youtube.com") is True
    assert domain_matches("notyoutube.com", "youtube.com") is False


def test_calculate_limit_streaks_day_close_and_breach() -> None:
    """Limit streaks count today while within budget (parity) and reset on breach."""
    # Created 2026-11-24; today is 2026-11-28.
    # Nov 24 (0s <= 1800s), Nov 25 (2400s > 1800s BREACH), Nov 26 (900s), Nov 27 (0s), Nov 28 (0s)
    usage = {"2026-11-25": 2400, "2026-11-26": 900}
    info = calculate_limit_streaks(usage, 30, "2026-11-24T09:00:00", reference_date=date(2026, 11, 28))
    assert info.best == 3
    assert info.current == 3  # Nov 26 + Nov 27 + Nov 28

    # If today (Nov 28) exceeds budget, current_streak drops to 0 immediately.
    breached_today = {**usage, "2026-11-28": 1801}
    info_breached = calculate_limit_streaks(
        breached_today, 30, "2026-11-24T09:00:00", reference_date=date(2026, 11, 28)
    )
    assert info_breached.current == 0
    assert info_breached.best == 2


def test_evaluate_limit_completed_dates() -> None:
    """Dates from created_at through today within budget are returned."""
    days = get_week_dates(date(2026, 11, 28), week_offset=0)  # Nov 23..29
    usage = {"2026-11-25": 2000, "2026-11-26": 600, "2026-11-28": 100}
    completed = evaluate_limit_completed_dates(
        usage, 30, "2026-11-24T10:00:00", days, date(2026, 11, 28)
    )
    # Nov 23 (before created_at), Nov 25 (breached), Nov 29 (future) excluded; Nov 28 (within budget) included
    assert completed == ["2026-11-24", "2026-11-26", "2026-11-27", "2026-11-28"]


def test_calculate_focus_streaks_strict_100_percent() -> None:
    """Focus timer streaks require 100% of target_minutes_per_day to mark a day complete."""
    # Target = 30m (1800s). Nov 26 = 1800s (100%), Nov 27 = 1800s (100%), Nov 28 = 1200s (partial)
    focus = {"2026-11-26": 1800, "2026-11-27": 1800, "2026-11-28": 1200}
    info = calculate_focus_streaks(focus, 30, reference_date=date(2026, 11, 28))
    assert info.current == 2  # yesterday grace period keeps Nov 26-27 streak alive
    assert info.best == 2

    # Reaching 1800s on Nov 28 increments streak to 3.
    focus["2026-11-28"] = 1800
    info_full = calculate_focus_streaks(focus, 30, reference_date=date(2026, 11, 28))
    assert info_full.current == 3
    assert info_full.best == 3
