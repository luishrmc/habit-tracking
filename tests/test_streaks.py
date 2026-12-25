"""Unit tests for streak continuity, yesterday grace period, book progress, and period bounds."""

from __future__ import annotations

from datetime import date

import pytest

from backend.models import (
    calculate_streaks,
    compute_book_progress,
    get_month_dates,
    get_week_dates,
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
    current_week = get_week_dates(date(2026, 11, 27), week_offset=0)
    assert len(current_week) == 7
    assert current_week[0] == date(2026, 11, 23)
    assert current_week[-1] == date(2026, 11, 29)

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


def test_compute_book_progress_edge_cases() -> None:
    """Book progress handles missing inputs, custom start, final-day cap, single page, and completion."""
    # Missing/invalid total_pages or pages_per_day returns empty progress.
    empty = compute_book_progress(set(), "2026-11-28", None, 20)
    assert empty.pages_read is None
    assert empty.book_range_label is None
    assert empty.is_finished is False

    zero_ppd = compute_book_progress(set(), "2026-11-28", 300, 0)
    assert zero_ppd.pages_read is None
    assert zero_ppd.book_range_label is None

    # Day 1 unchecked: p. 1–20, 0/295
    d1_unchecked = compute_book_progress(set(), "2026-11-28", 295, 20, starting_page=1)
    assert d1_unchecked.pages_read == 0
    assert d1_unchecked.book_start_page == 1
    assert d1_unchecked.book_end_page == 20
    assert d1_unchecked.book_range_label == "p. 1–20"
    assert d1_unchecked.book_progress_pct == 0
    assert d1_unchecked.is_finished is False

    # Day 1 checked today: pages_read advances, range label stays p. 1–20 for today
    d1_checked = compute_book_progress({"2026-11-28"}, "2026-11-28", 295, 20, starting_page=1)
    assert d1_checked.pages_read == 20
    assert d1_checked.book_start_page == 1
    assert d1_checked.book_end_page == 20
    assert d1_checked.book_range_label == "p. 1–20"
    assert d1_checked.book_progress_pct == 7
    assert d1_checked.is_finished is False

    # Next day advances to p. 21–40
    d2 = compute_book_progress({"2026-11-28"}, "2026-11-29", 295, 20, starting_page=1)
    assert d2.pages_read == 20
    assert d2.book_start_page == 21
    assert d2.book_end_page == 40
    assert d2.book_range_label == "p. 21–40"

    # Custom starting page 41 of 320 -> 40 pages already read
    custom = compute_book_progress(set(), "2026-11-28", 320, 20, starting_page=41)
    assert custom.pages_read == 40
    assert custom.book_start_page == 41
    assert custom.book_end_page == 60
    assert custom.book_range_label == "p. 41–60"
    assert custom.book_progress_pct == 12

    # Final-day cap: start=281, total=295 -> p. 281–295
    final_cap = compute_book_progress(set(), "2026-11-28", 295, 20, starting_page=281)
    assert final_cap.book_start_page == 281
    assert final_cap.book_end_page == 295
    assert final_cap.book_range_label == "p. 281–295"
    assert final_cap.is_finished is False

    # Single final page: start=295, total=295 -> "p. 295"
    single_last = compute_book_progress(set(), "2026-11-28", 295, 20, starting_page=295)
    assert single_last.book_start_page == 295
    assert single_last.book_end_page == 295
    assert single_last.book_range_label == "p. 295"
    assert single_last.is_finished is False

    # Completed final day -> "Finished", 100%
    finished = compute_book_progress({"2026-11-28"}, "2026-11-28", 295, 20, starting_page=281)
    assert finished.pages_read == 295
    assert finished.book_range_label == "Finished"
    assert finished.book_progress_pct == 100
    assert finished.is_finished is True

    # Already past end on subsequent days -> raw_start > total_pages
    post_finish = compute_book_progress({"2026-11-28"}, "2026-11-29", 295, 20, starting_page=281)
    assert post_finish.pages_read == 295
    assert post_finish.book_start_page is None
    assert post_finish.book_end_page is None
    assert post_finish.book_range_label == "Finished"
    assert post_finish.book_progress_pct == 100
    assert post_finish.is_finished is True

    # Future completion dates are excluded from pages_read and range math
    future_ignored = compute_book_progress({"2026-11-29"}, "2026-11-28", 295, 20, starting_page=1)
    assert future_ignored.pages_read == 0
    assert future_ignored.book_range_label == "p. 1–20"
