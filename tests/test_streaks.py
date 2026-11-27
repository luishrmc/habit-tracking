"""Unit tests for streak continuity, yesterday grace period, and Monday week bounds."""

from __future__ import annotations

from datetime import date

import pytest

from backend.models import calculate_streaks, get_week_dates, parse_local_date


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
