"""Pydantic schemas, date utilities, and pure streak/statistics calculations."""

from __future__ import annotations

import calendar
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal
from pydantic import BaseModel, Field, field_validator, model_validator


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


def normalize_domain(raw: str) -> str:
    """Normalize a URL or hostname to a lowercase domain without scheme, path, port, or www."""
    cleaned = raw.strip().lower()
    if "://" in cleaned:
        cleaned = cleaned.split("://", 1)[1]
    cleaned = cleaned.split("/", 1)[0].split("?", 1)[0].split("#", 1)[0]
    cleaned = cleaned.split(":", 1)[0]
    if cleaned.startswith("www."):
        cleaned = cleaned[4:]
    if not cleaned or any(ch.isspace() for ch in cleaned):
        raise ValueError(f"Invalid domain pattern '{raw}'.")
    return cleaned


def domain_matches(hostname: str, pattern: str) -> bool:
    """Return True when hostname matches pattern exactly or as a subdomain."""
    try:
        host = normalize_domain(hostname)
        pat = normalize_domain(pattern)
    except ValueError:
        return False
    return host == pat or host.endswith(f".{pat}")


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


def calculate_limit_streaks(
    usage_by_date: dict[str, int],
    max_minutes_per_day: int,
    created_at_str: str,
    reference_date: date | None = None,
) -> StreakInfo:
    """Compute current and best streaks for a time-limit habit (parity with daily goals)."""
    today = reference_date or date.today()
    created_date = parse_local_date(created_at_str[:10])
    max_seconds = max_minutes_per_day * 60

    if today < created_date:
        return StreakInfo(current=0, best=0)

    best_streak = 0
    run = 0
    cursor = created_date
    while cursor <= today:
        secs = usage_by_date.get(cursor.isoformat(), 0)
        if secs <= max_seconds:
            run += 1
            if run > best_streak:
                best_streak = run
        else:
            run = 0
        cursor += timedelta(days=1)

    return StreakInfo(current=run, best=best_streak)


def evaluate_limit_completed_dates(
    usage_by_date: dict[str, int],
    max_minutes_per_day: int,
    created_at_str: str,
    period_days: Iterable[date],
    today: date,
) -> list[str]:
    """Return dates from created_at through today where limit habit stayed within budget."""
    created_date = parse_local_date(created_at_str[:10])
    max_seconds = max_minutes_per_day * 60
    completed: list[str] = []
    for day in period_days:
        if created_date <= day <= today:
            key = day.isoformat()
            if usage_by_date.get(key, 0) <= max_seconds:
                completed.append(key)
    return sorted(completed)


def evaluate_focus_completed_dates(
    focus_by_date: dict[str, int],
    target_minutes_per_day: int,
) -> set[str]:
    """Return local YYYY-MM-DD dates where logged focus time reached 100% of target."""
    target_seconds = target_minutes_per_day * 60
    return {day_key for day_key, secs in focus_by_date.items() if secs >= target_seconds}


def calculate_focus_streaks(
    focus_by_date: dict[str, int],
    target_minutes_per_day: int,
    reference_date: date | None = None,
) -> StreakInfo:
    """Compute streaks for focus_timer habits using strict 100% target completion."""
    completed = evaluate_focus_completed_dates(focus_by_date, target_minutes_per_day)
    return calculate_streaks(completed, reference_date=reference_date)


class HabitCreate(BaseModel):
    """Request payload for creating a new habit."""

    name: str = Field(..., min_length=1, max_length=60)
    category: str = Field(default="Health", min_length=1, max_length=30)
    emoji: str = Field(default="🎯", min_length=1, max_length=16)
    color: str = Field(default="indigo", min_length=1, max_length=20)
    target_per_week: int = Field(default=7, ge=1, le=7)
    habit_type: Literal["positive", "limit", "focus_timer"] = "positive"
    max_minutes_per_day: int | None = Field(default=None, ge=1, le=1440)
    limit_unit: Literal["minutes", "hours"] = "minutes"
    tracked_domains: list[str] = Field(default_factory=list)
    target_minutes_per_day: int | None = Field(default=None, ge=1, le=1440)
    pomodoro_focus_minutes: int = Field(default=25, ge=1, le=180)
    pomodoro_break_minutes: int = Field(default=5, ge=1, le=60)

    @field_validator("name", "category", "emoji", "color")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        """Trim whitespace and reject blank strings."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("tracked_domains")
    @classmethod
    def normalize_domains_list(cls, values: list[str]) -> list[str]:
        """Normalize and deduplicate tracked domain patterns."""
        seen: list[str] = []
        for raw in values:
            norm = normalize_domain(raw)
            if norm not in seen:
                seen.append(norm)
        return seen

    @model_validator(mode="after")
    def validate_type_fields(self) -> HabitCreate:
        """Validate type-specific duration and domain fields."""
        if self.habit_type == "limit":
            if self.max_minutes_per_day is None:
                raise ValueError("max_minutes_per_day is required for limit habits.")
            if not self.tracked_domains:
                raise ValueError("At least one tracked domain is required for limit habits.")
            self.target_minutes_per_day = None
        elif self.habit_type == "focus_timer":
            if self.target_minutes_per_day is None:
                raise ValueError("target_minutes_per_day is required for focus_timer habits.")
            self.max_minutes_per_day = None
            self.tracked_domains = []
        else:
            self.max_minutes_per_day = None
            self.target_minutes_per_day = None
            self.limit_unit = "minutes"
            self.tracked_domains = []
        return self


class HabitUpdate(BaseModel):
    """Request payload for partially updating an active habit."""

    name: str | None = Field(default=None, min_length=1, max_length=60)
    category: str | None = Field(default=None, min_length=1, max_length=30)
    emoji: str | None = Field(default=None, min_length=1, max_length=16)
    color: str | None = Field(default=None, min_length=1, max_length=20)
    target_per_week: int | None = Field(default=None, ge=1, le=7)
    habit_type: Literal["positive", "limit", "focus_timer"] | None = None
    max_minutes_per_day: int | None = Field(default=None, ge=1, le=1440)
    limit_unit: Literal["minutes", "hours"] | None = None
    tracked_domains: list[str] | None = None
    target_minutes_per_day: int | None = Field(default=None, ge=1, le=1440)
    pomodoro_focus_minutes: int | None = Field(default=None, ge=1, le=180)
    pomodoro_break_minutes: int | None = Field(default=None, ge=1, le=60)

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

    @field_validator("tracked_domains")
    @classmethod
    def normalize_optional_domains(cls, values: list[str] | None) -> list[str] | None:
        """Normalize and deduplicate tracked domain patterns when provided."""
        if values is None:
            return None
        seen: list[str] = []
        for raw in values:
            norm = normalize_domain(raw)
            if norm not in seen:
                seen.append(norm)
        return seen


class HabitResponse(BaseModel):
    """Habit representation enriched with period completions and streak metrics."""

    id: int
    name: str
    category: str
    emoji: str
    color: str
    target_per_week: int
    habit_type: Literal["positive", "limit", "focus_timer"] = "positive"
    max_minutes_per_day: int | None = None
    limit_unit: Literal["minutes", "hours"] = "minutes"
    tracked_domains: list[str] = Field(default_factory=list)
    target_minutes_per_day: int | None = None
    pomodoro_focus_minutes: int = 25
    pomodoro_break_minutes: int = 5
    created_at: str
    archived_at: str | None = None
    current_streak: int
    best_streak: int
    completed_dates: list[str]
    today_usage_seconds: int = 0
    daily_usage_seconds: dict[str, int] = Field(default_factory=dict)
    today_focus_seconds: int = 0
    daily_focus_seconds: dict[str, int] = Field(default_factory=dict)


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


class TrackedDomainHabit(BaseModel):
    """Active time-limit habit descriptor exposed to domain usage sync clients."""

    id: int
    name: str
    emoji: str
    max_minutes_per_day: int
    limit_unit: Literal["minutes", "hours"] = "minutes"
    tracked_domains: list[str]
    today_usage_seconds: int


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


class TimeEvolutionPoint(BaseModel):
    """Single day usage/focus vs. threshold for the Time Tracking Evolution chart."""

    date: str
    day_label: str
    seconds_spent: int
    minutes_spent: float
    exceeded: bool
    met_target: bool = False
    is_future: bool
    target_minutes: int | None = None


class TimeEvolutionResponse(BaseModel):
    """Time-evolution dataset for a selected time-limit or focus-timer habit."""

    habit_id: int
    name: str
    emoji: str
    habit_type: Literal["limit", "focus_timer"] = "limit"
    limit_unit: Literal["minutes", "hours"] = "minutes"
    max_minutes_per_day: int
    target_minutes_per_day: int | None = None
    period: Literal["week", "month"]
    points: list[TimeEvolutionPoint]
    target_minutes: list[int] = Field(default_factory=list)


class FocusSyncRequest(BaseModel):
    """Request payload for syncing elapsed Pomodoro focus seconds."""

    habit_id: int
    date: str
    delta_seconds: int = Field(..., gt=0, le=86400)
    today: str | None = None

    @field_validator("date")
    @classmethod
    def validate_date(cls, value: str) -> str:
        """Validate focus date as YYYY-MM-DD."""
        parse_local_date(value)
        return value

    @field_validator("today")
    @classmethod
    def validate_today(cls, value: str | None) -> str | None:
        """Validate optional today override as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value


class FocusSyncResponse(BaseModel):
    """Result of syncing focus time for a focus_timer habit."""

    habit_id: int
    date: str
    seconds_spent: int
    target_minutes_per_day: int
    completed: bool


class UsageSyncEntry(BaseModel):
    """Single accumulated browser-usage delta for a local calendar date and domain."""

    date: str
    domain: str
    delta_seconds: int = Field(..., gt=0, le=86400)

    @field_validator("date")
    @classmethod
    def validate_date(cls, value: str) -> str:
        """Validate usage date as YYYY-MM-DD."""
        parse_local_date(value)
        return value

    @field_validator("domain")
    @classmethod
    def validate_domain(cls, value: str) -> str:
        """Normalize incoming hostname."""
        return normalize_domain(value)


class UsageSyncRequest(BaseModel):
    """Batch heartbeat payload for domain usage sync."""

    today: str | None = None
    entries: list[UsageSyncEntry] = Field(default_factory=list)

    @field_validator("today")
    @classmethod
    def validate_today(cls, value: str | None) -> str | None:
        """Validate optional today override as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value


class UsageSyncHabitStatus(BaseModel):
    """Updated daily usage and breach status for a synced limit habit."""

    habit_id: int
    name: str
    today_usage_seconds: int
    max_minutes_per_day: int
    exceeded: bool


class UsageSyncResponse(BaseModel):
    """Result of syncing browser domain usage deltas."""

    synced_entries: int
    habits: list[UsageSyncHabitStatus]


class FocusHabitSummary(BaseModel):
    """Summary of an active focus_timer habit for mini-player selectors."""

    id: int
    name: str
    emoji: str
    target_minutes_per_day: int
    limit_unit: Literal["minutes", "hours"] = "minutes"
    pomodoro_focus_minutes: int = 25
    pomodoro_break_minutes: int = 5
    today_focus_seconds: int = 0
    completed: bool = False


class PomodoroActionRequest(BaseModel):
    """Payload for starting, pausing, or resetting the shared Pomodoro timer."""

    habit_id: int | None = None
    today: str | None = None
    sound_enabled: bool | None = None

    @field_validator("today")
    @classmethod
    def validate_today(cls, value: str | None) -> str | None:
        """Validate optional today override as YYYY-MM-DD."""
        if value is not None:
            parse_local_date(value)
        return value


class PomodoroStateResponse(BaseModel):
    """Authoritative shared Pomodoro timer state for web and PiP clients."""

    habit_id: int | None = None
    habit_name: str | None = None
    habit_emoji: str | None = None
    phase: Literal["focus", "break"] = "focus"
    status: Literal["running", "paused", "idle"] = "idle"
    target_end_ts: int | None = None
    remaining_seconds: int = 1500
    block_duration_seconds: int = 1500
    today_focus_seconds: int = 0
    target_minutes_per_day: int = 30
    limit_unit: Literal["minutes", "hours"] = "minutes"
    completed: bool = False
    sound_enabled: bool = True
    server_now_ts: int
    focus_habits: list[FocusHabitSummary] = Field(default_factory=list)


class WidgetHabitItem(BaseModel):
    """Compact habit entry for the read-only Scriptable home-screen widget."""

    id: int
    name: str
    emoji: str
    color: str
    habit_type: Literal["positive", "limit", "focus_timer"]
    completed_today: bool
    current_streak: int


class WidgetSummaryResponse(BaseModel):
    """Lightweight read-only daily summary for the iPhone Scriptable widget."""

    date: str
    today_completed: int
    today_total: int
    today_pct: int
    remaining_count: int
    top_streak: int
    top_streak_habit: str
    habits: list[WidgetHabitItem]
