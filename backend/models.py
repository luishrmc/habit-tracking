"""Pydantic schemas, date utilities, and pure streak/statistics calculations."""

from __future__ import annotations

import calendar
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal
from pydantic import BaseModel, Field, field_validator


@dataclass(frozen=True)
class StreakInfo:
    """Computed current active streak and all-time best streak."""

    current: int
    best: int


def parse_local_date(date_str: str) -> date:
    """Parse a strict YYYY-MM-DD date string into a datetime.date."""
    try:
        return datetime.strptime(date_str, "%Y-%m-%d").date()
    except ValueError as exc:
        raise ValueError(f"Invalid date '{date_str}'; expected YYYY-MM-DD.") from exc


def resolve_reference_date(today_str: str | None) -> date:
    """Resolve client-provided YYYY-MM-DD date or fall back to server local today."""
    if today_str is None:
        return date.today()
    return parse_local_date(today_str)


def get_week_dates(reference_date: date, week_offset: int = 0) -> list[date]:
    """Return the 7 Monday-through-Sunday dates for the requested week offset."""
    monday = reference_date - timedelta(days=reference_date.weekday()) + timedelta(weeks=week_offset)
    return [monday + timedelta(days=offset) for offset in range(7)]


def get_month_dates(reference_date: date, month_offset: int = 0) -> list[date]:
    """Return all calendar dates (1..N) for the requested month offset."""
    total_months = (reference_date.year * 12 + (reference_date.month - 1)) + month_offset
    year, month_zero = divmod(total_months, 12)
    month = month_zero + 1
    days_in_month = calendar.monthrange(year, month)[1]
    return [date(year, month, day) for day in range(1, days_in_month + 1)]


def prorate_monthly_target(target_per_week: int, days_in_month: int) -> int:
    """Scale a weekly habit target to a calendar month, capped at days_in_month."""
    return min(days_in_month, round((target_per_week * days_in_month) / 7))


def calculate_streaks(
    completed_dates: Iterable[str],
    reference_date: date | None = None,
) -> StreakInfo:
    """Compute current active streak (with yesterday grace period) and best streak."""
    today = reference_date or date.today()
    unique_dates: set[date] = set()
    for raw in completed_dates:
        parsed = parse_local_date(raw)
        if parsed <= today:
            unique_dates.add(parsed)

    if not unique_dates:
        return StreakInfo(current=0, best=0)

    # Current streak: active if completed today, or unlogged today but completed yesterday.
    yesterday = today - timedelta(days=1)
    if today in unique_dates:
        cursor: date | None = today
    elif yesterday in unique_dates:
        cursor = yesterday
    else:
        cursor = None

    current_streak = 0
    while cursor is not None and cursor in unique_dates:
        current_streak += 1
        cursor -= timedelta(days=1)

    # Best streak: longest consecutive run across all recorded dates.
    sorted_dates = sorted(unique_dates)
    best_streak = 0
    run = 0
    prev: date | None = None
    for day in sorted_dates:
        if prev is not None and (day - prev).days == 1:
            run += 1
        else:
            run = 1
        if run > best_streak:
            best_streak = run
        prev = day

    return StreakInfo(current=current_streak, best=best_streak)


class HabitCreate(BaseModel):
    """Request payload for creating a new habit."""

    name: str = Field(..., min_length=1, max_length=60)
    category: str = Field(default="Health", min_length=1, max_length=30)
    emoji: str = Field(default="🎯", min_length=1, max_length=16)
    color: str = Field(default="indigo", min_length=1, max_length=20)
    target_per_week: int = Field(default=7, ge=1, le=7)

    @field_validator("name", "category", "emoji", "color")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        """Trim whitespace and reject blank strings."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class HabitUpdate(BaseModel):
    """Request payload for partially updating an active habit."""

    name: str | None = Field(default=None, min_length=1, max_length=60)
    category: str | None = Field(default=None, min_length=1, max_length=30)
    emoji: str | None = Field(default=None, min_length=1, max_length=16)
    color: str | None = Field(default=None, min_length=1, max_length=20)
    target_per_week: int | None = Field(default=None, ge=1, le=7)

    @field_validator("name", "category", "emoji", "color")
    @classmethod
    def strip_non_empty_optional(cls, value: str | None) -> str | None:
        """Trim whitespace and reject blank strings when provided."""
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class HabitResponse(BaseModel):
    """Habit representation enriched with week completions and streak metrics."""

    id: int
    name: str
    category: str
    emoji: str
    color: str
    target_per_week: int
    created_at: str
    archived_at: str | None = None
    current_streak: int
    best_streak: int
    completed_dates: list[str]


class LogToggleRequest(BaseModel):
    """Request payload for toggling a daily habit completion."""

    habit_id: int
    completed_date: str
    today: str | None = None

    @field_validator("completed_date")
    @classmethod
    def validate_completed_date(cls, value: str) -> str:
        """Validate completed_date as YYYY-MM-DD."""
        parse_local_date(value)
        return value

    @field_validator("today")
    @classmethod
    def validate_today(cls, value: str | None) -> str | None:
        """Validate optional today override as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value


class LogToggleResponse(BaseModel):
    """Result of toggling a habit completion for a specific date."""

    habit_id: int
    completed_date: str
    completed: bool


class CompleteAllTodayRequest(BaseModel):
    """Request payload for marking all active habits complete for today."""

    today: str | None = None
    category: str | None = None

    @field_validator("today")
    @classmethod
    def validate_today(cls, value: str | None) -> str | None:
        """Validate optional today override as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value


class CompleteAllTodayResponse(BaseModel):
    """Result of completing all active habits for today."""

    completed_date: str
    added_count: int


class DailyRate(BaseModel):
    """Completion percentage and counts for a single day in the selected week."""

    date: str
    day_label: str
    completed_count: int
    total_habits: int
    rate: int
    is_future: bool
    is_today: bool


class HabitStreakItem(BaseModel):
    """Per-habit streak summary for the Streak Momentum chart."""

    id: int
    name: str
    emoji: str
    color: str
    current_streak: int
    best_streak: int


class StatsResponse(BaseModel):
    """Aggregated KPIs and chart datasets for the dashboard."""

    period: Literal["week", "month"] = "week"
    today: str
    week_start: str
    week_end: str
    today_completed: int
    today_total: int
    today_pct: int
    weekly_checks: int
    weekly_target_total: int
    weekly_pct: int
    perfect_days: int
    daily_avg_pct: int
    top_active_streak: int
    top_active_habit: str
    top_best_streak: int
    top_best_habit: str
    daily_rates: list[DailyRate]
    habit_streaks: list[HabitStreakItem]
