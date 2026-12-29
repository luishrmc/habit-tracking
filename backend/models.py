"""Pydantic schemas, date utilities, book progress math, and streak calculations."""

from __future__ import annotations

import calendar
import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

HabitType = Literal[
    "positive",
    "book",
    "scheduled",
    "milestone",
    "counter",
    "checklist",
    "clean_streak",
    "rating",
]

TimeSlot = Literal["morning", "afternoon", "evening", "anytime"]

REMINDER_TIME_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")


def validate_reminder_time(value: str | None) -> str | None:
    """Validate optional 24-hour HH:MM reminder time (00:00..23:59)."""
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if not REMINDER_TIME_RE.match(cleaned):
        raise ValueError(
            f"Invalid reminder_time '{value}'; expected 24-hour HH:MM (00:00..23:59)."
        )
    return cleaned


@dataclass(frozen=True)
class StreakInfo:
    """Computed current active streak and all-time best streak."""

    current: int
    best: int


@dataclass(frozen=True)
class BookProgress:
    """Computed reading progress and daily page-range assignment for a book habit."""

    pages_read: int | None
    book_start_page: int | None
    book_end_page: int | None
    book_range_label: str | None
    book_progress_pct: int | None
    is_finished: bool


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
    rest_dates: Iterable[str] | None = None,
) -> StreakInfo:
    """Compute current active streak (with yesterday grace period) and best streak.

    Rest days are neutral: they bridge streaks without breaking them and do not increment counts.
    """
    today = reference_date or date.today()
    unique_dates: set[date] = set()
    for raw in completed_dates:
        parsed = parse_local_date(raw)
        if parsed <= today:
            unique_dates.add(parsed)

    if not unique_dates:
        return StreakInfo(current=0, best=0)

    rest_set: set[date] = set()
    if rest_dates:
        for raw in rest_dates:
            parsed = parse_local_date(raw)
            if parsed <= today:
                rest_set.add(parsed)

    # Current streak: active if completed/rested today, or unlogged today with yesterday grace.
    yesterday = today - timedelta(days=1)
    if today in unique_dates or today in rest_set:
        cursor: date | None = today
    elif yesterday in unique_dates or yesterday in rest_set:
        cursor = yesterday
    else:
        cursor = None

    current_streak = 0
    while cursor is not None and (cursor in unique_dates or cursor in rest_set):
        if cursor in unique_dates:
            current_streak += 1
        cursor -= timedelta(days=1)

    # Best streak: longest run of completed days bridged neutrally by rest days.
    sorted_dates = sorted(unique_dates | rest_set)
    best_streak = 0
    run = 0
    prev: date | None = None
    for day in sorted_dates:
        if prev is not None and (day - prev).days == 1:
            if day in unique_dates:
                run += 1
        else:
            run = 1 if day in unique_dates else 0
        if run > best_streak:
            best_streak = run
        prev = day

    return StreakInfo(current=current_streak, best=best_streak)


def calculate_scheduled_streaks(
    completed_dates: Iterable[str],
    reference_date: date | None = None,
    weekly_target: int = 1,
    rest_dates: Iterable[str] | None = None,
) -> StreakInfo:
    """Compute consecutive met Monday-Sunday week streaks with current-week grace period.

    Rest days reduce a week's effective target; a fully-rested week with 0 completions is neutral.
    """
    today = reference_date or date.today()
    unique_dates: set[date] = set()
    for raw in completed_dates:
        parsed = parse_local_date(raw)
        if parsed <= today:
            unique_dates.add(parsed)

    if not unique_dates:
        return StreakInfo(current=0, best=0)

    rest_set: set[date] = set()
    if rest_dates:
        for raw in rest_dates:
            parsed = parse_local_date(raw)
            if parsed <= today:
                rest_set.add(parsed)

    threshold = max(1, weekly_target)
    week_counts: dict[date, int] = {}
    for day in unique_dates:
        week_start = day - timedelta(days=day.weekday())
        week_counts[week_start] = week_counts.get(week_start, 0) + 1

    rest_week_counts: dict[date, int] = {}
    for day in rest_set:
        week_start = day - timedelta(days=day.weekday())
        rest_week_counts[week_start] = rest_week_counts.get(week_start, 0) + 1

    met_weeks: set[date] = set()
    neutral_weeks: set[date] = set()
    for wk in set(week_counts.keys()) | set(rest_week_counts.keys()):
        count = week_counts.get(wk, 0)
        rest_in_week = rest_week_counts.get(wk, 0)
        eff_target = max(0, threshold - rest_in_week)
        if eff_target == 0 and count == 0:
            neutral_weeks.add(wk)
        elif count >= max(1, eff_target) or (eff_target == 0 and count > 0):
            met_weeks.add(wk)

    if not met_weeks:
        return StreakInfo(current=0, best=0)

    active_weeks = met_weeks | neutral_weeks
    current_week_start = today - timedelta(days=today.weekday())
    if current_week_start in active_weeks:
        cursor: date | None = current_week_start
    elif (current_week_start - timedelta(days=7)) in active_weeks:
        cursor = current_week_start - timedelta(days=7)
    else:
        cursor = None

    current_streak = 0
    while cursor is not None and cursor in active_weeks:
        if cursor in met_weeks:
            current_streak += 1
        cursor -= timedelta(days=7)

    sorted_weeks = sorted(active_weeks)
    best_streak = 0
    run = 0
    prev: date | None = None
    for wk in sorted_weeks:
        if prev is not None and (wk - prev).days == 7:
            if wk in met_weeks:
                run += 1
        else:
            run = 1 if wk in met_weeks else 0
        if run > best_streak:
            best_streak = run
        prev = wk

    return StreakInfo(current=current_streak, best=best_streak)


def compute_progress_range(
    completed_dates: set[str],
    today_key: str,
    total_units: int | None,
    daily_goal_units: int | None,
    start_unit: int = 1,
    *,
    finished_label: str = "Finished",
    range_prefix: str = "p.",
) -> BookProgress:
    """Compute deterministic daily range and cumulative progress for book or milestone habits."""
    if not total_units or total_units <= 0 or not daily_goal_units or daily_goal_units <= 0:
        return BookProgress(
            pages_read=None,
            book_start_page=None,
            book_end_page=None,
            book_range_label=None,
            book_progress_pct=None,
            is_finished=False,
        )

    base_read = max(0, (start_unit or 1) - 1)
    completed_before_today = sum(1 for d in completed_dates if d < today_key)
    completed_total = sum(1 for d in completed_dates if d <= today_key)

    units_read = min(total_units, base_read + completed_total * daily_goal_units)
    is_finished = units_read >= total_units
    progress_pct = min(100, round((units_read / total_units) * 100))

    raw_start = base_read + completed_before_today * daily_goal_units + 1
    if raw_start > total_units:
        start_today: int | None = None
        end_today: int | None = None
        range_label = finished_label
    else:
        start_today = raw_start
        end_today = min(total_units, raw_start + daily_goal_units - 1)
        if is_finished:
            range_label = finished_label
        elif start_today == end_today:
            range_label = f"{range_prefix} {start_today}"
        else:
            range_label = f"{range_prefix} {start_today}–{end_today}"

    return BookProgress(
        pages_read=units_read,
        book_start_page=start_today,
        book_end_page=end_today,
        book_range_label=range_label,
        book_progress_pct=progress_pct,
        is_finished=is_finished,
    )


def compute_book_progress(
    completed_dates: set[str],
    today_key: str,
    total_pages: int | None,
    pages_per_day: int | None,
    starting_page: int = 1,
) -> BookProgress:
    """Compute deterministic daily page range and cumulative progress for a book habit."""
    return compute_progress_range(
        completed_dates,
        today_key,
        total_pages,
        pages_per_day,
        starting_page,
        finished_label="Finished",
        range_prefix="p.",
    )


def format_milestone_badge(
    unit_label: str,
    start: int | None,
    end: int | None,
    is_finished: bool,
) -> str:
    """Format a compact widget badge for a milestone habit (e.g. 'L7–8' or 'Done')."""
    if is_finished or start is None or end is None:
        return "Done"
    prefix = (unit_label.strip()[:1] or "U").upper()
    if start == end:
        return f"{prefix}{start}"
    return f"{prefix}{start}–{end}"


def format_counter_value(value: float) -> str:
    """Format a counter numeric value cleanly without trailing zeros (e.g. 5.0 -> '5', 1.5 -> '1.5')."""
    rounded = round(float(value), 2)
    if rounded == 0:
        return "0"
    if rounded.is_integer():
        return str(int(rounded))
    return f"{rounded:.2f}".rstrip("0").rstrip(".")


def format_counter_badge(value: float, daily_target: float) -> str:
    """Format a compact counter badge (e.g. '5/8')."""
    return f"{format_counter_value(value)}/{format_counter_value(daily_target)}"


def format_checklist_badge(checked_count: int, total_items: int) -> str:
    """Format a compact checklist badge (e.g. '2/3')."""
    return f"{checked_count}/{total_items}"


def calculate_clean_streaks(
    start_date_str: str | None,
    slip_dates: set[str],
    reference_date: date,
    rest_dates: set[str] | None = None,
) -> StreakInfo:
    """Compute current and best clean-day streaks from start_date through reference_date.

    Rest days are neutral: they neither reset nor increment the clean-day streak.
    """
    if start_date_str:
        try:
            start = parse_local_date(start_date_str)
        except ValueError:
            start = reference_date
    else:
        start = reference_date

    if start > reference_date:
        return StreakInfo(current=0, best=0)

    rest_set = rest_dates or set()
    running = 0
    best = 0
    cursor = start
    while cursor <= reference_date:
        day_iso = cursor.isoformat()
        if day_iso in rest_set:
            pass
        elif day_iso in slip_dates:
            running = 0
        else:
            running += 1
            if running > best:
                best = running
        cursor += timedelta(days=1)

    return StreakInfo(current=running, best=best)


def format_rating_badge(value: int | None) -> str:
    """Format a compact 1-5 rating badge (e.g. '4/5' or '–/5')."""
    if value is None:
        return "–/5"
    return f"{value}/5"


def normalize_checklist_items(items: list[str] | None) -> list[str]:
    """Trim checklist items, drop blank entries, and enforce 2..10 items of 1..40 chars."""
    if items is None:
        raise ValueError("checklist_items is required for checklist habits.")
    cleaned = [str(item).strip() for item in items if str(item).strip()]
    if len(cleaned) < 2 or len(cleaned) > 10:
        raise ValueError("checklist_items must contain between 2 and 10 non-empty items.")
    for item in cleaned:
        if len(item) > 40:
            raise ValueError("Each checklist item must be at most 40 characters.")
    return cleaned


class HabitCreate(BaseModel):
    """Request payload for creating a new positive, book, scheduled, milestone, counter, or checklist habit."""

    name: str = Field(..., min_length=1, max_length=60)
    category: str = Field(default="Health", min_length=1, max_length=30)
    emoji: str = Field(default="🎯", min_length=1, max_length=16)
    color: str = Field(default="indigo", min_length=1, max_length=20)
    target_per_week: int = Field(default=7, ge=1, le=7)
    habit_type: HabitType = "positive"
    total_pages: int | None = Field(default=None, ge=1, le=50000)
    pages_per_day: int | None = Field(default=None, ge=1, le=10000)
    starting_page: int = Field(default=1, ge=1, le=50000)
    unit_label: str | None = Field(default=None, min_length=1, max_length=24)
    total_units: int | None = Field(default=None, ge=1, le=50000)
    daily_goal_units: int | None = Field(default=None, ge=1, le=10000)
    start_unit: int | None = Field(default=None, ge=1, le=50000)
    daily_target: float | None = Field(default=None, gt=0, le=100000)
    step_size: float | None = Field(default=None, gt=0, le=10000)
    checklist_items: list[str] | None = Field(default=None)
    start_date: str | None = Field(default=None, max_length=10)
    low_label: str | None = Field(default=None, min_length=1, max_length=20)
    high_label: str | None = Field(default=None, min_length=1, max_length=20)
    sync_to_calendar: bool = False
    reminder_time: str | None = Field(default=None, max_length=5)
    duration_minutes: int = Field(default=30, ge=5, le=240)
    reminder_minutes_before: int = Field(default=0, ge=0, le=120)
    time_slot: TimeSlot = "anytime"
    sort_order: int = 0

    @field_validator("reminder_time")
    @classmethod
    def check_reminder_time(cls, value: str | None) -> str | None:
        """Validate optional reminder_time as strict 24-hour HH:MM."""
        return validate_reminder_time(value)

    @field_validator("name", "category", "emoji", "color")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        """Trim whitespace and reject blank strings."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("unit_label", "low_label", "high_label")
    @classmethod
    def strip_unit_label(cls, value: str | None) -> str | None:
        """Trim whitespace and reject blank optional label strings when provided."""
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Label cannot be blank.")
        return cleaned

    @field_validator("start_date")
    @classmethod
    def validate_start_date(cls, value: str | None) -> str | None:
        """Validate optional start_date as YYYY-MM-DD."""
        if value is None:
            return None
        cleaned = value.strip()
        parse_local_date(cleaned)
        return cleaned

    @model_validator(mode="after")
    def validate_type_fields(self) -> HabitCreate:
        """Validate type-specific fields across all supported habit types."""
        if self.habit_type == "book":
            if self.total_pages is None:
                raise ValueError("total_pages is required for book habits.")
            if self.pages_per_day is None:
                raise ValueError("pages_per_day is required for book habits.")
            if self.starting_page > self.total_pages:
                raise ValueError("starting_page must be less than or equal to total_pages.")
            self.unit_label = None
            self.total_units = None
            self.daily_goal_units = None
            self.start_unit = None
            self.daily_target = None
            self.step_size = None
            self.checklist_items = None
            self.start_date = None
            self.low_label = None
            self.high_label = None
        elif self.habit_type == "milestone":
            if self.total_units is None:
                raise ValueError("total_units is required for milestone habits.")
            if self.daily_goal_units is None:
                raise ValueError("daily_goal_units is required for milestone habits.")
            effective_start = self.start_unit if self.start_unit is not None else 1
            if effective_start > self.total_units:
                raise ValueError("start_unit must be less than or equal to total_units.")
            self.unit_label = self.unit_label or "Lesson"
            self.start_unit = effective_start
            self.total_pages = None
            self.pages_per_day = None
            self.starting_page = 1
            self.daily_target = None
            self.step_size = None
            self.checklist_items = None
            self.start_date = None
            self.low_label = None
            self.high_label = None
        elif self.habit_type == "counter":
            if self.daily_target is None:
                raise ValueError("daily_target is required for counter habits.")
            self.step_size = self.step_size if self.step_size is not None else 1.0
            self.unit_label = self.unit_label or "times"
            self.total_pages = None
            self.pages_per_day = None
            self.starting_page = 1
            self.total_units = None
            self.daily_goal_units = None
            self.start_unit = None
            self.checklist_items = None
            self.start_date = None
            self.low_label = None
            self.high_label = None
        elif self.habit_type == "checklist":
            self.checklist_items = normalize_checklist_items(self.checklist_items)
            self.total_pages = None
            self.pages_per_day = None
            self.starting_page = 1
            self.unit_label = None
            self.total_units = None
            self.daily_goal_units = None
            self.start_unit = None
            self.daily_target = None
            self.step_size = None
            self.start_date = None
            self.low_label = None
            self.high_label = None
        elif self.habit_type == "clean_streak":
            self.total_pages = None
            self.pages_per_day = None
            self.starting_page = 1
            self.unit_label = None
            self.total_units = None
            self.daily_goal_units = None
            self.start_unit = None
            self.daily_target = None
            self.step_size = None
            self.checklist_items = None
            self.low_label = None
            self.high_label = None
        elif self.habit_type == "rating":
            self.low_label = self.low_label or "Low"
            self.high_label = self.high_label or "High"
            self.total_pages = None
            self.pages_per_day = None
            self.starting_page = 1
            self.unit_label = None
            self.total_units = None
            self.daily_goal_units = None
            self.start_unit = None
            self.daily_target = None
            self.step_size = None
            self.checklist_items = None
            self.start_date = None
        else:
            self.total_pages = None
            self.pages_per_day = None
            self.starting_page = 1
            self.unit_label = None
            self.total_units = None
            self.daily_goal_units = None
            self.start_unit = None
            self.daily_target = None
            self.step_size = None
            self.checklist_items = None
            self.start_date = None
            self.low_label = None
            self.high_label = None
        return self


class HabitUpdate(BaseModel):
    """Request payload for partially updating an active habit."""

    name: str | None = Field(default=None, min_length=1, max_length=60)
    category: str | None = Field(default=None, min_length=1, max_length=30)
    emoji: str | None = Field(default=None, min_length=1, max_length=16)
    color: str | None = Field(default=None, min_length=1, max_length=20)
    target_per_week: int | None = Field(default=None, ge=1, le=7)
    habit_type: HabitType | None = None
    total_pages: int | None = Field(default=None, ge=1, le=50000)
    pages_per_day: int | None = Field(default=None, ge=1, le=10000)
    starting_page: int | None = Field(default=None, ge=1, le=50000)
    unit_label: str | None = Field(default=None, min_length=1, max_length=24)
    total_units: int | None = Field(default=None, ge=1, le=50000)
    daily_goal_units: int | None = Field(default=None, ge=1, le=10000)
    start_unit: int | None = Field(default=None, ge=1, le=50000)
    daily_target: float | None = Field(default=None, gt=0, le=100000)
    step_size: float | None = Field(default=None, gt=0, le=10000)
    checklist_items: list[str] | None = Field(default=None)
    start_date: str | None = Field(default=None, max_length=10)
    low_label: str | None = Field(default=None, min_length=1, max_length=20)
    high_label: str | None = Field(default=None, min_length=1, max_length=20)
    sync_to_calendar: bool | None = None
    reminder_time: str | None = Field(default=None, max_length=5)
    duration_minutes: int | None = Field(default=None, ge=5, le=240)
    reminder_minutes_before: int | None = Field(default=None, ge=0, le=120)
    time_slot: TimeSlot | None = None
    sort_order: int | None = None

    @field_validator("reminder_time")
    @classmethod
    def check_reminder_time_optional(cls, value: str | None) -> str | None:
        """Validate optional reminder_time as strict 24-hour HH:MM."""
        return validate_reminder_time(value)

    @field_validator("name", "category", "emoji", "color", "unit_label", "low_label", "high_label")
    @classmethod
    def strip_non_empty_optional(cls, value: str | None) -> str | None:
        """Trim whitespace and reject blank strings when provided."""
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("start_date")
    @classmethod
    def validate_start_date_optional(cls, value: str | None) -> str | None:
        """Validate optional start_date as YYYY-MM-DD."""
        if value is None:
            return None
        cleaned = value.strip()
        parse_local_date(cleaned)
        return cleaned


class HabitResponse(BaseModel):
    """Habit representation enriched with period completions, streaks, and type progress."""

    id: int
    name: str
    category: str
    emoji: str
    color: str
    target_per_week: int
    habit_type: HabitType = "positive"
    total_pages: int | None = None
    pages_per_day: int | None = None
    starting_page: int = 1
    pages_read: int | None = None
    book_start_page: int | None = None
    book_end_page: int | None = None
    book_range_label: str | None = None
    book_progress_pct: int | None = None
    is_finished: bool = False
    streak_unit: Literal["days", "weeks"] = "days"
    week_completed: int | None = None
    week_target: int | None = None
    unit_label: str | None = None
    total_units: int | None = None
    daily_goal_units: int | None = None
    start_unit: int | None = None
    units_read: int | None = None
    milestone_start: int | None = None
    milestone_end: int | None = None
    milestone_range_label: str | None = None
    milestone_progress_pct: int | None = None
    daily_target: float | None = None
    step_size: float | None = None
    today_value: float | None = None
    daily_values: dict[str, float] | None = None
    checklist_items: list[str] | None = None
    today_checked_indices: list[int] | None = None
    daily_checked_indices: dict[str, list[int]] | None = None
    start_date: str | None = None
    low_label: str | None = None
    high_label: str | None = None
    today_is_slip: bool = False
    slip_dates: list[str] | None = None
    slip_notes: dict[str, str] | None = None
    today_rating: int | None = None
    daily_ratings: dict[str, int] | None = None
    sync_to_calendar: bool = False
    reminder_time: str | None = None
    duration_minutes: int = 30
    reminder_minutes_before: int = 0
    gcal_event_id: str | None = None
    display_badge: str | None = None
    time_slot: TimeSlot = "anytime"
    sort_order: int = 0
    created_at: str
    archived_at: str | None = None
    current_streak: int
    best_streak: int
    completed_dates: list[str]
    rest_dates: list[str] = Field(default_factory=list)
    today_is_rest: bool = False


class HabitReorderItem(BaseModel):
    """Single habit sort_order update item."""

    habit_id: int
    sort_order: int = Field(..., ge=0)


class HabitReorderRequest(BaseModel):
    """Request payload for atomically reordering active habits."""

    items: list[HabitReorderItem] | None = None
    habit_ids: list[int] | None = None

    @model_validator(mode="after")
    def validate_non_empty(self) -> HabitReorderRequest:
        """Require exactly one non-empty reorder format."""
        if self.items is None and self.habit_ids is None:
            raise ValueError("Provide either 'items' or 'habit_ids'.")
        if self.items is not None and self.habit_ids is not None:
            raise ValueError("Provide only one of 'items' or 'habit_ids', not both.")
        if self.items is not None and len(self.items) == 0:
            raise ValueError("'items' must not be empty.")
        if self.habit_ids is not None and len(self.habit_ids) == 0:
            raise ValueError("'habit_ids' must not be empty.")
        return self


class LogToggleRequest(BaseModel):
    """Request payload for toggling a daily habit completion."""

    habit_id: int
    completed_date: str | None = None
    today: str | None = None

    @field_validator("completed_date")
    @classmethod
    def validate_completed_date(cls, value: str | None) -> str | None:
        """Validate optional completed_date as YYYY-MM-DD."""
        if value is not None:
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


class CounterUpdateRequest(BaseModel):
    """Request payload for updating a counter habit value for a date."""

    date: str | None = None
    today: str | None = None
    delta: float | None = None
    value: float | None = None

    @field_validator("date")
    @classmethod
    def validate_date(cls, value: str | None) -> str | None:
        """Validate optional date as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value

    @field_validator("today")
    @classmethod
    def validate_today(cls, value: str | None) -> str | None:
        """Validate optional today override as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value


class CounterUpdateResponse(BaseModel):
    """Result of updating a counter habit value for a specific date."""

    habit_id: int
    date: str
    value: float
    daily_target: float
    completed: bool
    display_badge: str


class ChecklistUpdateRequest(BaseModel):
    """Request payload for toggling or setting checklist items for a date."""

    date: str | None = None
    today: str | None = None
    toggle_index: int | None = None
    checked_indices: list[int] | None = None

    @field_validator("date")
    @classmethod
    def validate_date(cls, value: str | None) -> str | None:
        """Validate optional date as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value

    @field_validator("today")
    @classmethod
    def validate_today(cls, value: str | None) -> str | None:
        """Validate optional today override as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value


class ChecklistUpdateResponse(BaseModel):
    """Result of updating checklist progress for a specific date."""

    habit_id: int
    date: str
    checked_indices: list[int]
    total_items: int
    completed: bool
    display_badge: str


class SlipUpdateRequest(BaseModel):
    """Request payload for logging or removing a slip on a clean_streak habit."""

    date: str | None = None
    today: str | None = None
    is_slip: bool = True
    note: str | None = Field(default=None, max_length=120)

    @field_validator("date")
    @classmethod
    def validate_date(cls, value: str | None) -> str | None:
        """Validate optional date as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value

    @field_validator("today")
    @classmethod
    def validate_today(cls, value: str | None) -> str | None:
        """Validate optional today override as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value


class SlipUpdateResponse(BaseModel):
    """Result of updating a slip entry for a clean_streak habit."""

    habit_id: int
    date: str
    is_slip: bool
    note: str | None = None
    current_streak: int
    best_streak: int
    display_badge: str


class RatingUpdateRequest(BaseModel):
    """Request payload for setting or clearing a 1-5 rating for a date."""

    date: str | None = None
    today: str | None = None
    value: int | None = Field(default=None, ge=1, le=5)

    @field_validator("date")
    @classmethod
    def validate_date(cls, value: str | None) -> str | None:
        """Validate optional date as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value

    @field_validator("today")
    @classmethod
    def validate_today(cls, value: str | None) -> str | None:
        """Validate optional today override as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value


class RatingUpdateResponse(BaseModel):
    """Result of updating a rating habit value for a specific date."""

    habit_id: int
    date: str
    value: int | None = None
    completed: bool
    display_badge: str


class RestDayUpdateRequest(BaseModel):
    """Request payload for toggling a neutral rest/freeze day on any habit."""

    date: str
    active: bool = True
    today: str | None = None


class RestDayUpdateResponse(BaseModel):
    """Result of toggling a rest/freeze day for a habit."""

    habit_id: int
    date: str
    active: bool
    rest_dates: list[str]
    current_streak: int
    best_streak: int
    streak_unit: Literal["days", "weeks"] = "days"
    display_badge: str | None = None


class RestDayAllRequest(BaseModel):
    """Request payload for toggling a neutral rest/freeze day across all active habits."""

    date: str | None = None
    active: bool = True
    today: str | None = None


class RestDayAllResponse(BaseModel):
    """Result of toggling a rest/freeze day across all active habits."""

    date: str
    active: bool
    updated_count: int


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


class CategoryCreate(BaseModel):
    """Request payload for creating a custom habit category."""

    name: str = Field(..., min_length=1, max_length=30)
    label: str | None = Field(default=None, min_length=1, max_length=40)

    @field_validator("name", "label")
    @classmethod
    def strip_category_fields(cls, value: str | None) -> str | None:
        """Trim whitespace and reject blank strings."""
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class CategoryResponse(BaseModel):
    """Habit category representation."""

    id: int
    name: str
    label: str
    created_at: str


class WidgetHabitItem(BaseModel):
    """Compact habit entry for the read-only Scriptable home-screen widget."""

    id: int
    name: str
    emoji: str
    color: str
    habit_type: HabitType
    completed_today: bool
    current_streak: int
    streak_unit: Literal["days", "weeks"] = "days"
    display_badge: str | None = None
    book_range_label: str | None = None
    pages_read: int | None = None
    total_pages: int | None = None
    is_finished: bool = False


BadgeState = Literal["active", "cracked", "lost"]
BadgeTheme = Literal["read", "run", "sleep", "hygiene", "orbit"]
OrbitVisualStatus = Literal["thriving", "at_risk", "cracking", "broken", "shielded"]


class VisualState(BaseModel):
    """Top-level Orbit visual integrity state for the day."""

    status: OrbitVisualStatus
    missed_days: int
    completion_ratio_today: float
    headline: str


class BadgeItem(BaseModel):
    """Automaticity badge and decay/comeback snapshot for a single habit."""

    habit_id: int
    name: str
    emoji: str
    color: str
    habit_type: HabitType
    theme: BadgeTheme
    tier_id: str | None = None
    material: str | None = None
    tier_label: str | None = None
    best_tier_id: str | None = None
    best_material: str | None = None
    best_tier_label: str | None = None
    next_tier_id: str | None = None
    next_tier_label: str | None = None
    current_value: int
    best_value: int
    next_threshold: int | None = None
    progress_pct: int
    unit: Literal["days", "completions"]
    state: BadgeState
    missed_days: int
    comeback_progress: int = Field(default=0, ge=0, le=3)
    is_rest_today: bool = False


class BadgesSummaryResponse(BaseModel):
    """Aggregate summary counts and highest tier across all badges."""

    total_habits: int
    earned_count: int
    active_count: int
    cracked_count: int
    lost_count: int
    highest_tier_id: str | None = None
    highest_material: str | None = None
    highest_tier_label: str | None = None


class MedalHistoryItem(BaseModel):
    """Persistent earned medal record for the Trophy Room."""

    id: int
    habit_id: int | None = None
    habit_name: str
    habit_emoji: str | None = None
    habit_type: str
    theme: str
    tier_id: str
    tier_label: str
    material: str
    threshold: int
    first_unlocked_at: str
    times_earned: int = 1
    is_archived_habit: bool = False


class BadgesResponse(BaseModel):
    """Full response payload for GET /api/badges."""

    date: str
    visual_state: VisualState
    summary: BadgesSummaryResponse
    badges: list[BadgeItem]
    trophy_room: list[MedalHistoryItem] = Field(default_factory=list)


class WidgetSummaryResponse(BaseModel):
    """Lightweight read-only daily summary for the iPhone Scriptable widget."""

    date: str
    today_completed: int
    today_total: int
    today_pct: int
    remaining_count: int
    top_streak: int
    top_streak_unit: Literal["d", "w"] = "d"
    top_streak_habit: str | None = None
    habits: list[WidgetHabitItem]
    visual_state: VisualState | None = None
    featured_badges: list[BadgeItem] = Field(default_factory=list)


class ReminderHabitItem(BaseModel):
    """Compact due habit entry for iOS Shortcuts daily reminders."""

    id: int
    name: str
    emoji: str
    habit_type: str
    display_badge: str | None = None


class RemindersResponse(BaseModel):
    """Lightweight read-only daily reminder payload for iOS Shortcuts."""

    date: str
    remaining_count: int
    due_habits: list[ReminderHabitItem]
    message: str


class ImportBackupRequest(BaseModel):
    """Request payload for atomically restoring a JSON backup."""

    schema_version: int = 1
    exported_at: str | None = None
    categories: list[dict[str, object]]
    habits: list[dict[str, object]]
    completions: list[dict[str, object]]
    habit_log_meta: list[dict[str, object]] = Field(default_factory=list)
    medal_history: list[dict[str, object]] = Field(default_factory=list)


class ImportBackupResponse(BaseModel):
    """Summary counts returned after a successful atomic backup restore."""

    schema_version: int
    categories_imported: int
    habits_imported: int
    completions_imported: int
    habit_log_meta_imported: int
    medal_history_imported: int = 0


class GCalStatusResponse(BaseModel):
    """Status snapshot for the optional one-way Google Calendar sync."""

    configured: bool
    connected: bool
    calendar_id: str | None = None
    synced_count: int = 0
    last_error: str | None = None


class GCalSyncResponse(BaseModel):
    """Summary returned after a manual one-way Google Calendar reconciliation."""

    created: int = 0
    updated: int = 0
    deleted: int = 0
    errors: int = 0
    last_error: str | None = None
