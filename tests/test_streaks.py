"""Unit tests for streak continuity, yesterday grace period, book progress, and period bounds."""

from __future__ import annotations

from datetime import date

import pytest

from backend.models import (
    calculate_clean_streaks,
    calculate_scheduled_streaks,
    calculate_streaks,
    compute_book_progress,
    compute_progress_range,
    format_checklist_badge,
    format_counter_badge,
    format_counter_value,
    format_milestone_badge,
    format_rating_badge,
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


def test_calculate_scheduled_streaks_rest_days_and_grace() -> None:
    """Scheduled weekly streaks ignore rest days, honor current-week grace, and deduplicate dates."""
    # Empty set -> 0 / 0
    assert calculate_scheduled_streaks([], date(2026, 11, 25), weekly_target=3).current == 0
    assert calculate_scheduled_streaks([], date(2026, 11, 25), weekly_target=3).best == 0

    # Week of 2026-11-09 (3 logs), 2026-11-16 (3 logs), current week 2026-11-23 (only 1 log on Wed 25th).
    # Grace period keeps current streak = 2 because prior 2 weeks met target=3.
    dates = [
        "2026-11-09",
        "2026-11-11",
        "2026-11-13",
        "2026-11-13",  # duplicate should not double count
        "2026-11-16",
        "2026-11-18",
        "2026-11-20",
        "2026-11-25",
    ]
    grace = calculate_scheduled_streaks(dates, date(2026, 11, 25), weekly_target=3)
    assert grace.current == 2
    assert grace.best == 2

    # Meeting current week's quota bumps current & best to 3.
    dates_met = dates + ["2026-11-23", "2026-11-24"]
    met = calculate_scheduled_streaks(dates_met, date(2026, 11, 25), weekly_target=3)
    assert met.current == 3
    assert met.best == 3

    # Missed prior week resets current to 0 (even with logs in current week not yet meeting quota), keeps best.
    broken_dates = [
        "2026-11-02",
        "2026-11-04",
        "2026-11-06",
        "2026-11-09",
        "2026-11-11",
        "2026-11-13",
        # 2026-11-16 week missed (only 1 log)
        "2026-11-17",
        # current week 2026-11-23 only 1 log
        "2026-11-24",
    ]
    broken = calculate_scheduled_streaks(broken_dates, date(2026, 11, 25), weekly_target=3)
    assert broken.current == 0
    assert broken.best == 2


def test_compute_progress_range_milestone_edge_cases() -> None:
    """Milestone range math uses shared compute_progress_range with custom prefix and finished label."""
    # Day 1 unchecked: Lesson 1–2, 0/11
    d1 = compute_progress_range(
        set(),
        "2026-11-28",
        total_units=11,
        daily_goal_units=2,
        start_unit=1,
        finished_label="Completed",
        range_prefix="Lesson",
    )
    assert d1.pages_read == 0
    assert d1.book_range_label == "Lesson 1–2"
    assert d1.is_finished is False
    assert format_milestone_badge("Lesson", d1.book_start_page, d1.book_end_page, d1.is_finished) == "L1–2"

    # Single final unit: start=11, total=11 -> "Lesson 11" and badge "L11"
    single = compute_progress_range(
        set(),
        "2026-11-28",
        total_units=11,
        daily_goal_units=2,
        start_unit=11,
        finished_label="Completed",
        range_prefix="Lesson",
    )
    assert single.book_range_label == "Lesson 11"
    assert format_milestone_badge("Lesson", single.book_start_page, single.book_end_page, single.is_finished) == "L11"

    # Completed final unit -> "Completed" and badge "Done"
    done = compute_progress_range(
        {"2026-11-28"},
        "2026-11-28",
        total_units=11,
        daily_goal_units=2,
        start_unit=10,
        finished_label="Completed",
        range_prefix="Lesson",
    )
    assert done.pages_read == 11
    assert done.book_progress_pct == 100
    assert done.book_range_label == "Completed"
    assert done.is_finished is True
    assert format_milestone_badge("Lesson", done.book_start_page, done.book_end_page, done.is_finished) == "Done"


def test_counter_and_checklist_badge_formatters() -> None:
    """Counter value/badge and checklist badge formatters produce clean compact strings."""
    assert format_counter_value(0.0) == "0"
    assert format_counter_value(-0.0) == "0"
    assert format_counter_value(5.0) == "5"
    assert format_counter_value(1.5) == "1.5"
    assert format_counter_value(0.25) == "0.25"
    assert format_counter_value(2.10) == "2.1"

    assert format_counter_badge(5.0, 8.0) == "5/8"
    assert format_counter_badge(1.5, 2.0) == "1.5/2"
    assert format_counter_badge(0.25, 1.0) == "0.25/1"

    assert format_checklist_badge(0, 3) == "0/3"
    assert format_checklist_badge(2, 3) == "2/3"
    assert format_checklist_badge(3, 3) == "3/3"


def test_calculate_clean_streaks_slips_and_restore() -> None:
    """Clean streaks count clean days from start_date, reset on slips, and restore when removed."""
    ref = date(2026, 11, 28)

    # No slips from 2026-11-17 through 2026-11-28 inclusive = 12 clean days.
    clean = calculate_clean_streaks("2026-11-17", set(), ref)
    assert clean.current == 12
    assert clean.best == 12

    # Slip today resets current to 0 while preserving prior 11-day best.
    slip_today = calculate_clean_streaks("2026-11-17", {"2026-11-28"}, ref)
    assert slip_today.current == 0
    assert slip_today.best == 11

    # Slip in the middle (2026-11-22) splits into 5 clean days before and 6 clean days after.
    slip_mid = calculate_clean_streaks("2026-11-17", {"2026-11-22"}, ref)
    assert slip_mid.current == 6
    assert slip_mid.best == 6

    # Removing slip restores the full 12-day streak.
    restored = calculate_clean_streaks("2026-11-17", set(), ref)
    assert restored.current == 12
    assert restored.best == 12

    # Future start_date yields 0/0.
    future = calculate_clean_streaks("2026-11-29", set(), ref)
    assert future.current == 0
    assert future.best == 0

    # Invalid start_date falls back to reference_date (1 clean day if no slip).
    invalid = calculate_clean_streaks("not-a-date", set(), ref)
    assert invalid.current == 1
    assert invalid.best == 1

    # Rating badge formatter.
    assert format_rating_badge(None) == "–/5"
    assert format_rating_badge(4) == "4/5"
    assert format_rating_badge(1) == "1/5"
    assert format_rating_badge(5) == "5/5"


def test_calculate_streaks_rest_days_bridge_without_incrementing() -> None:
    """Rest days bridge streaks neutrally without incrementing streak counts."""
    # Mon-Wed done (3), Thu rest (0), Fri done (1) -> current=4, best=4
    res = calculate_streaks(
        completed_dates=["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-25"],
        reference_date=date(2026, 12, 25),
        rest_dates=["2026-12-24"],
    )
    assert res.current == 4
    assert res.best == 4

    # Today rested, yesterday done -> preserves yesterday's streak without dropping to 0
    end_rest = calculate_streaks(
        completed_dates=["2026-12-23", "2026-12-24"],
        reference_date=date(2026, 12, 25),
        rest_dates=["2026-12-25"],
    )
    assert end_rest.current == 2
    assert end_rest.best == 2

    # All-rest with zero completions -> (0, 0)
    all_rest = calculate_streaks(
        completed_dates=[],
        reference_date=date(2026, 12, 25),
        rest_dates=["2026-12-24", "2026-12-25"],
    )
    assert all_rest.current == 0
    assert all_rest.best == 0

    # Leading rest day + gap after rest day does not bridge an unlogged gap
    gap = calculate_streaks(
        completed_dates=["2026-12-21", "2026-12-24"],
        reference_date=date(2026, 12, 24),
        rest_dates=["2026-12-20", "2026-12-22"],
    )
    assert gap.current == 1
    assert gap.best == 1

    # Future rest day is ignored
    future_rest = calculate_streaks(
        completed_dates=["2026-12-23"],
        reference_date=date(2026, 12, 25),
        rest_dates=["2026-12-26"],
    )
    assert future_rest.current == 0
    assert future_rest.best == 1


def test_calculate_scheduled_streaks_with_rest_days() -> None:
    """Rest days reduce a week's effective target; fully-rested weeks bridge neutrally."""
    # Week of 2026-12-07: 3/3 (met)
    # Week of 2026-12-14: 0 done, 3 rested -> eff_target=0 (neutral bridge)
    # Week of 2026-12-21: 2 done, 1 rested -> eff_target=2 (met)
    dates = [
        "2026-12-07",
        "2026-12-09",
        "2026-12-11",
        "2026-12-21",
        "2026-12-23",
    ]
    rest = [
        "2026-12-14",
        "2026-12-15",
        "2026-12-16",
        "2026-12-22",
    ]
    res = calculate_scheduled_streaks(
        dates,
        reference_date=date(2026, 12, 25),
        weekly_target=3,
        rest_dates=rest,
    )
    # Neutral week bridges without incrementing: 2 met weeks total
    assert res.current == 2
    assert res.best == 2


def test_calculate_clean_streaks_with_rest_days() -> None:
    """Rest days are neutral in clean_streak calculations (neither reset nor increment)."""
    ref = date(2026, 12, 25)
    # 2026-12-21..2026-12-25 = 5 days; 2026-12-23 is a rest day -> 4 clean days
    neutral = calculate_clean_streaks(
        "2026-12-21",
        set(),
        ref,
        rest_dates={"2026-12-23"},
    )
    assert neutral.current == 4
    assert neutral.best == 4

    # If a date is both in rest_dates and slip_dates, rest takes precedence (neutral)
    rest_over_slip = calculate_clean_streaks(
        "2026-12-21",
        {"2026-12-23"},
        ref,
        rest_dates={"2026-12-23"},
    )
    assert rest_over_slip.current == 4
    assert rest_over_slip.best == 4
