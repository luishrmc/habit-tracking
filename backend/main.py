"""FastAPI application, REST API routes, and static frontend mounting."""

from __future__ import annotations

import json
import os
import sqlite3
from contextlib import asynccontextmanager
from datetime import date, datetime
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from dataclasses import asdict

from backend import gcal_sync
from backend.badges import (
    COMEBACK_MATERIAL,
    COMEBACK_THRESHOLD,
    COMEBACK_TIER_ID,
    compute_tier_earned_cycles,
    compute_visual_state,
    evaluate_habit_badge,
    qualifying_tiers_for_badge,
    select_featured_badges,
    summarize_badges,
    tier_label_for_id,
    tier_rank_for_id,
)
from backend.database import get_db, init_db
from backend.models import (
    BadgeItem,
    BadgesResponse,
    BadgesSummaryResponse,
    CategoryCreate,
    CategoryResponse,
    ChecklistUpdateRequest,
    ChecklistUpdateResponse,
    CompleteAllTodayRequest,
    CompleteAllTodayResponse,
    CounterUpdateRequest,
    CounterUpdateResponse,
    DailyRate,
    GCalStatusResponse,
    GCalSyncResponse,
    HabitCreate,
    HabitReorderRequest,
    HabitResponse,
    HabitStreakItem,
    HabitUpdate,
    ImportBackupRequest,
    ImportBackupResponse,
    LogToggleRequest,
    LogToggleResponse,
    MedalHistoryItem,
    RatingUpdateRequest,
    RatingUpdateResponse,
    ReminderHabitItem,
    RemindersResponse,
    RestDayAllRequest,
    RestDayAllResponse,
    RestDayUpdateRequest,
    RestDayUpdateResponse,
    SlipUpdateRequest,
    SlipUpdateResponse,
    StatsResponse,
    VisualState,
    WidgetHabitItem,
    WidgetSummaryResponse,
    calculate_clean_streaks,
    calculate_scheduled_streaks,
    calculate_streaks,
    compute_book_progress,
    compute_progress_range,
    format_checklist_badge,
    format_counter_badge,
    format_milestone_badge,
    format_rating_badge,
    get_month_dates,
    get_week_dates,
    normalize_checklist_items,
    parse_local_date,
    prorate_monthly_target,
    resolve_reference_date,
)
from backend.seed import seed_database

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
SHORT_DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
MAX_CATEGORIES = 5


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Ensure the SQLite schema is initialized when the server starts."""
    init_db()
    yield


app = FastAPI(
    title="Orbit Habit Tracking API",
    version="1.0.0",
    lifespan=lifespan,
)

DEFAULT_CORS_ORIGIN_REGEX = (
    r"^(?:http://(?:[a-z0-9-]+\.)?localhost(?::\d+)?"
    r"|http://127\.0\.0\.1(?::\d+)?)$"
)


def build_cors_origin_regex() -> str:
    """Return strictly anchored CORS origin regex, allowing optional env override."""
    override = os.getenv("CORS_ORIGIN_REGEX", "").strip()
    return override if override else DEFAULT_CORS_ORIGIN_REGEX


app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=build_cors_origin_regex(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=500)


def _parse_config_json(raw: str | None) -> dict[str, object]:
    """Safely parse a habit's config_json column into a dict."""
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except (ValueError, TypeError):
        return {}


CALENDAR_CONFIG_KEYS = (
    "sync_to_calendar",
    "reminder_time",
    "duration_minutes",
    "reminder_minutes_before",
    "gcal_event_id",
)


def _extract_calendar_config(cfg: dict[str, object]) -> dict[str, object]:
    """Extract normalized Google Calendar settings from a parsed config_json dict."""
    raw_sync = cfg.get("sync_to_calendar")
    raw_time = cfg.get("reminder_time")
    raw_duration = cfg.get("duration_minutes")
    raw_before = cfg.get("reminder_minutes_before")
    raw_event_id = cfg.get("gcal_event_id")

    reminder_time = str(raw_time).strip() if isinstance(raw_time, str) and raw_time.strip() else None
    gcal_event_id = (
        str(raw_event_id).strip()
        if isinstance(raw_event_id, str) and raw_event_id.strip()
        else None
    )
    try:
        duration_minutes = int(raw_duration) if raw_duration is not None else 30
    except (ValueError, TypeError):
        duration_minutes = 30
    try:
        reminder_minutes_before = int(raw_before) if raw_before is not None else 0
    except (ValueError, TypeError):
        reminder_minutes_before = 0

    return {
        "sync_to_calendar": bool(raw_sync),
        "reminder_time": reminder_time,
        "duration_minutes": duration_minutes,
        "reminder_minutes_before": reminder_minutes_before,
        "gcal_event_id": gcal_event_id,
    }


def _merge_calendar_config(
    base_cfg: dict[str, object],
    cal_values: dict[str, object],
) -> dict[str, object]:
    """Merge calendar settings into config_json while preserving unrelated keys."""
    merged = dict(base_cfg)
    for key in CALENDAR_CONFIG_KEYS:
        if key in cal_values:
            val = cal_values[key]
            if val is None and key in ("reminder_time", "gcal_event_id"):
                merged.pop(key, None)
            else:
                merged[key] = val
    return merged


def _serialize_config_json(cfg: dict[str, object]) -> str | None:
    """Serialize a config dict to JSON, returning None when empty."""
    return json.dumps(cfg) if cfg else None


def _build_gcal_habit_row(row: sqlite3.Row) -> dict[str, object]:
    """Build the dict expected by backend.gcal_sync from a SQLite habit row."""
    cal_cfg = _extract_calendar_config(_parse_config_json(row["config_json"]))
    return {
        "id": int(row["id"]),
        "name": str(row["name"]),
        "emoji": str(row["emoji"]),
        "habit_type": str(row["habit_type"]),
        "archived_at": row["archived_at"],
        **cal_cfg,
    }


def _set_habit_gcal_event_id(
    conn: sqlite3.Connection,
    habit_id: int,
    event_id: str | None,
) -> None:
    """Update only gcal_event_id inside a habit's config_json without clobbering other keys."""
    row = conn.execute("SELECT config_json FROM habits WHERE id = ?", (habit_id,)).fetchone()
    if row is None:
        return
    cfg = _parse_config_json(row["config_json"])
    if event_id:
        cfg["gcal_event_id"] = event_id
    else:
        cfg.pop("gcal_event_id", None)
    conn.execute(
        "UPDATE habits SET config_json = ? WHERE id = ?",
        (_serialize_config_json(cfg), habit_id),
    )
    conn.commit()


def _fetch_log_meta_by_habit(
    conn: sqlite3.Connection,
    habit_ids: list[int],
) -> tuple[dict[int, dict[str, float]], dict[int, dict[str, list[int]]]]:
    """Load habit_log_meta rows grouped by habit_id into numeric values and checked index lists."""
    values_map: dict[int, dict[str, float]] = {hid: {} for hid in habit_ids}
    checked_map: dict[int, dict[str, list[int]]] = {hid: {} for hid in habit_ids}
    if not habit_ids:
        return values_map, checked_map

    placeholders = ",".join("?" for _ in habit_ids)
    rows = conn.execute(
        f"SELECT habit_id, log_date, value, meta_json FROM habit_log_meta WHERE habit_id IN ({placeholders})",
        habit_ids,
    ).fetchall()

    for row in rows:
        hid = int(row["habit_id"])
        log_date = str(row["log_date"])
        if row["value"] is not None:
            values_map[hid][log_date] = float(row["value"])
        if row["meta_json"]:
            meta = _parse_config_json(row["meta_json"])
            raw_checked = meta.get("checked")
            if isinstance(raw_checked, list):
                checked_map[hid][log_date] = sorted(
                    {int(i) for i in raw_checked if isinstance(i, int) and not isinstance(i, bool)}
                )

    return values_map, checked_map


def _fetch_slip_meta_by_habit(
    conn: sqlite3.Connection,
    habit_ids: list[int],
) -> dict[int, dict[str, str | None]]:
    """Load clean_streak slip dates and optional notes from habit_log_meta."""
    slips_map: dict[int, dict[str, str | None]] = {hid: {} for hid in habit_ids}
    if not habit_ids:
        return slips_map

    placeholders = ",".join("?" for _ in habit_ids)
    rows = conn.execute(
        f"SELECT habit_id, log_date, meta_json FROM habit_log_meta WHERE habit_id IN ({placeholders})",
        habit_ids,
    ).fetchall()

    for row in rows:
        hid = int(row["habit_id"])
        log_date = str(row["log_date"])
        if row["meta_json"]:
            meta = _parse_config_json(row["meta_json"])
            if meta.get("slip") is True:
                raw_note = meta.get("note")
                note = str(raw_note).strip() if raw_note is not None and str(raw_note).strip() else None
                slips_map[hid][log_date] = note

    return slips_map


def _fetch_rest_dates_by_habit(
    conn: sqlite3.Connection,
    habit_ids: list[int],
) -> dict[int, set[str]]:
    """Load rest/freeze YYYY-MM-DD dates (meta.rest_day is True) from habit_log_meta."""
    rest_map: dict[int, set[str]] = {hid: set() for hid in habit_ids}
    if not habit_ids:
        return rest_map

    placeholders = ",".join("?" for _ in habit_ids)
    rows = conn.execute(
        f"SELECT habit_id, log_date, meta_json FROM habit_log_meta WHERE habit_id IN ({placeholders})",
        habit_ids,
    ).fetchall()

    for row in rows:
        if row["meta_json"]:
            meta = _parse_config_json(row["meta_json"])
            if meta.get("rest_day") is True:
                rest_map[int(row["habit_id"])].add(str(row["log_date"]))

    return rest_map


def _is_rest_on_date(
    hid: int,
    day_key: str,
    rest_map: dict[int, set[str]],
) -> bool:
    """Return True if habit hid is marked as a rest/freeze day on day_key."""
    return day_key in rest_map.get(hid, set())


def _fetch_habits_with_logs(
    conn: sqlite3.Connection,
    *,
    category: str | None = None,
    include_archived: bool = False,
    archived_only: bool = False,
) -> tuple[list[sqlite3.Row], dict[int, set[str]]]:
    """Load supported habits and map each habit_id to completed YYYY-MM-DD strings."""
    conditions: list[str] = [
        "habit_type IN ('positive', 'book', 'scheduled', 'milestone', 'counter', 'checklist', 'clean_streak', 'rating')"
    ]
    params: list[object] = []

    if archived_only:
        conditions.append("archived_at IS NOT NULL")
    elif not include_archived:
        conditions.append("archived_at IS NULL")
    if category and category != "All":
        conditions.append("category = ?")
        params.append(category)

    where_clause = f"WHERE {' AND '.join(conditions)}"
    habits = conn.execute(
        f"SELECT * FROM habits {where_clause} ORDER BY sort_order ASC, id ASC",
        params,
    ).fetchall()

    if not habits:
        return [], {}

    habit_ids = [row["id"] for row in habits]
    placeholders = ",".join("?" for _ in habit_ids)
    logs = conn.execute(
        f"SELECT habit_id, completed_date FROM completions WHERE habit_id IN ({placeholders})",
        habit_ids,
    ).fetchall()

    log_map: dict[int, set[str]] = {hid: set() for hid in habit_ids}
    for log in logs:
        log_map[log["habit_id"]].add(log["completed_date"])

    return habits, log_map


def _build_habit_response(
    row: sqlite3.Row,
    all_dates: set[str],
    period_day_objs: list[date],
    ref_date: date,
    meta_values: dict[str, float] | None = None,
    meta_checked: dict[str, list[int]] | None = None,
    meta_slips: dict[str, str | None] | None = None,
    meta_rest: set[str] | None = None,
) -> HabitResponse:
    """Construct a HabitResponse with computed streaks, completions, and type-specific progress."""
    period_keys = {d.isoformat() for d in period_day_objs}
    period_completed = sorted(d for d in all_dates if d in period_keys)
    today_key = ref_date.isoformat()
    raw_type = row["habit_type"]
    habit_type = (
        raw_type
        if raw_type in (
            "positive",
            "book",
            "scheduled",
            "milestone",
            "counter",
            "checklist",
            "clean_streak",
            "rating",
        )
        else "positive"
    )
    total_pages = row["total_pages"] if habit_type == "book" else None
    pages_per_day = row["pages_per_day"] if habit_type == "book" else None
    starting_page = int(row["starting_page"] or 1) if habit_type == "book" else 1
    target_per_week = int(row["target_per_week"])

    streak_unit: Literal["days", "weeks"] = "days"
    week_completed: int | None = None
    week_target: int | None = None
    book_progress = None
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
    today_is_slip = False
    slip_dates: list[str] | None = None
    slip_notes: dict[str, str] | None = None
    today_rating: int | None = None
    daily_ratings: dict[str, int] | None = None
    is_finished = False
    display_badge: str | None = None

    rest_set = meta_rest or set()
    period_rest_dates = sorted(d for d in rest_set if d in period_keys)
    today_is_rest = today_key in rest_set

    if habit_type == "scheduled":
        streak_unit = "weeks"
        streaks = calculate_scheduled_streaks(
            all_dates,
            reference_date=ref_date,
            weekly_target=target_per_week,
            rest_dates=rest_set,
        )
        current_week_keys = {d.isoformat() for d in get_week_dates(ref_date, 0)}
        week_completed = sum(1 for d in all_dates if d in current_week_keys)
        week_target = target_per_week
        display_badge = f"{week_completed}/{week_target} wk"
    elif habit_type == "clean_streak":
        cfg = _parse_config_json(row["config_json"])
        raw_start_date = cfg.get("start_date")
        start_date = str(raw_start_date).strip() if raw_start_date else str(row["created_at"])[:10]
        all_slips = meta_slips or {}
        slip_date_set = set(all_slips.keys())
        streaks = calculate_clean_streaks(start_date, slip_date_set, ref_date, rest_dates=rest_set)
        today_is_slip = today_key in slip_date_set
        slip_dates = sorted(d for d in slip_date_set if d in period_keys)
        slip_notes = {
            d: note for d, note in all_slips.items() if d in period_keys and note is not None
        }
        display_badge = f"{streaks.current}d"
    else:
        streaks = calculate_streaks(all_dates, reference_date=ref_date, rest_dates=rest_set)

    if habit_type == "book":
        book_progress = compute_book_progress(
            all_dates, today_key, total_pages, pages_per_day, starting_page
        )
        is_finished = book_progress.is_finished
        display_badge = book_progress.book_range_label
    elif habit_type == "milestone":
        cfg = _parse_config_json(row["config_json"])
        raw_label = cfg.get("unit_label")
        unit_label = str(raw_label).strip() if raw_label else "Lesson"
        raw_total = cfg.get("total_units")
        raw_goal = cfg.get("daily_goal_units")
        raw_start = cfg.get("start_unit")
        total_units = int(raw_total) if raw_total is not None else None
        daily_goal_units = int(raw_goal) if raw_goal is not None else None
        start_unit = int(raw_start) if raw_start is not None else 1
        mp = compute_progress_range(
            all_dates,
            today_key,
            total_units,
            daily_goal_units,
            start_unit,
            finished_label="Completed",
            range_prefix=unit_label,
        )
        units_read = mp.pages_read
        milestone_start = mp.book_start_page
        milestone_end = mp.book_end_page
        milestone_range_label = mp.book_range_label
        milestone_progress_pct = mp.book_progress_pct
        is_finished = mp.is_finished
        display_badge = format_milestone_badge(
            unit_label, milestone_start, milestone_end, is_finished
        )
    elif habit_type == "counter":
        cfg = _parse_config_json(row["config_json"])
        raw_target = cfg.get("daily_target")
        raw_step = cfg.get("step_size")
        raw_label = cfg.get("unit_label")
        daily_target = float(raw_target) if raw_target is not None else 1.0
        step_size = float(raw_step) if raw_step is not None else 1.0
        unit_label = str(raw_label).strip() if raw_label else "times"
        all_vals = meta_values or {}
        today_value = float(all_vals.get(today_key, 0.0))
        daily_values = {d: v for d, v in all_vals.items() if d in period_keys}
        display_badge = format_counter_badge(today_value, daily_target)
    elif habit_type == "checklist":
        cfg = _parse_config_json(row["config_json"])
        raw_items = cfg.get("items")
        checklist_items = [str(item) for item in raw_items] if isinstance(raw_items, list) else []
        item_count = len(checklist_items)
        all_chk = meta_checked or {}
        today_checked_indices = sorted(
            i for i in all_chk.get(today_key, []) if 0 <= i < item_count
        )
        daily_checked_indices = {
            d: sorted(i for i in idxs if 0 <= i < item_count)
            for d, idxs in all_chk.items()
            if d in period_keys
        }
        display_badge = format_checklist_badge(len(today_checked_indices), item_count)
    elif habit_type == "rating":
        cfg = _parse_config_json(row["config_json"])
        low_label = str(cfg.get("low_label") or "Low").strip() or "Low"
        high_label = str(cfg.get("high_label") or "High").strip() or "High"
        all_vals = meta_values or {}
        ratings_int = {
            d: int(round(v)) for d, v in all_vals.items() if 1 <= int(round(v)) <= 5
        }
        today_rating = ratings_int.get(today_key)
        daily_ratings = {d: v for d, v in ratings_int.items() if d in period_keys}
        display_badge = format_rating_badge(today_rating)

    cal_cfg = _extract_calendar_config(_parse_config_json(row["config_json"]))
    raw_time_slot = row["time_slot"] if "time_slot" in row.keys() else None
    time_slot = (
        raw_time_slot
        if raw_time_slot in ("morning", "afternoon", "evening", "anytime")
        else "anytime"
    )
    sort_order = int(row["sort_order"] or 0) if "sort_order" in row.keys() else 0

    return HabitResponse(
        id=row["id"],
        name=row["name"],
        category=row["category"],
        emoji=row["emoji"],
        color=row["color"],
        target_per_week=target_per_week,
        habit_type=habit_type,  # type: ignore[arg-type]
        total_pages=total_pages,
        pages_per_day=pages_per_day,
        starting_page=starting_page,
        pages_read=book_progress.pages_read if book_progress else None,
        book_start_page=book_progress.book_start_page if book_progress else None,
        book_end_page=book_progress.book_end_page if book_progress else None,
        book_range_label=book_progress.book_range_label if book_progress else None,
        book_progress_pct=book_progress.book_progress_pct if book_progress else None,
        is_finished=is_finished,
        streak_unit=streak_unit,
        week_completed=week_completed,
        week_target=week_target,
        unit_label=unit_label,
        total_units=total_units,
        daily_goal_units=daily_goal_units,
        start_unit=start_unit,
        units_read=units_read,
        milestone_start=milestone_start,
        milestone_end=milestone_end,
        milestone_range_label=milestone_range_label,
        milestone_progress_pct=milestone_progress_pct,
        daily_target=daily_target,
        step_size=step_size,
        today_value=today_value,
        daily_values=daily_values,
        checklist_items=checklist_items,
        today_checked_indices=today_checked_indices,
        daily_checked_indices=daily_checked_indices,
        start_date=start_date,
        low_label=low_label,
        high_label=high_label,
        today_is_slip=today_is_slip,
        slip_dates=slip_dates,
        slip_notes=slip_notes,
        today_rating=today_rating,
        daily_ratings=daily_ratings,
        sync_to_calendar=bool(cal_cfg["sync_to_calendar"]),
        reminder_time=cal_cfg["reminder_time"],  # type: ignore[arg-type]
        duration_minutes=int(cal_cfg["duration_minutes"]),  # type: ignore[arg-type]
        reminder_minutes_before=int(cal_cfg["reminder_minutes_before"]),  # type: ignore[arg-type]
        gcal_event_id=cal_cfg["gcal_event_id"],  # type: ignore[arg-type]
        display_badge=display_badge,
        time_slot=time_slot,  # type: ignore[arg-type]
        sort_order=sort_order,
        created_at=row["created_at"],
        archived_at=row["archived_at"],
        current_streak=streaks.current,
        best_streak=streaks.best,
        completed_dates=period_completed,
        rest_dates=period_rest_dates,
        today_is_rest=today_is_rest,
    )


def _resolve_period_dates(
    ref_date: date,
    period: Literal["week", "month"],
    week_offset: int,
    month_offset: int,
) -> list[date]:
    """Return the ordered list of calendar dates for the requested week or month."""
    if period == "month":
        return get_month_dates(ref_date, month_offset)
    return get_week_dates(ref_date, week_offset)


def _parse_today_param(today: str | None) -> tuple[str, date]:
    """Parse optional YYYY-MM-DD query param or raise HTTP 400."""
    try:
        ref = resolve_reference_date(today)
        return ref.isoformat(), ref
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


def _fetch_single_habit_response(
    conn: sqlite3.Connection,
    habit_id: int,
    *,
    today: str | None = None,
    week_offset: int = 0,
    period: Literal["week", "month"] = "week",
    month_offset: int = 0,
) -> HabitResponse:
    """Fetch one habit by id with its streak metrics, completions, and progress."""
    _, ref_date = _parse_today_param(today)
    period_day_objs = _resolve_period_dates(ref_date, period, week_offset, month_offset)
    row = conn.execute("SELECT * FROM habits WHERE id = ?", (habit_id,)).fetchone()
    logs = conn.execute(
        "SELECT completed_date FROM completions WHERE habit_id = ?",
        (habit_id,),
    ).fetchall()
    all_dates = {log["completed_date"] for log in logs}
    values_map, checked_map = _fetch_log_meta_by_habit(conn, [habit_id])
    slips_map = _fetch_slip_meta_by_habit(conn, [habit_id])
    rest_map = _fetch_rest_dates_by_habit(conn, [habit_id])
    return _build_habit_response(
        row,
        all_dates,
        period_day_objs,
        ref_date,
        meta_values=values_map.get(habit_id),
        meta_checked=checked_map.get(habit_id),
        meta_slips=slips_map.get(habit_id),
        meta_rest=rest_map.get(habit_id),
    )


@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Return service health status."""
    return {"status": "ok"}


@app.get("/api/habits", response_model=list[HabitResponse])
def list_habits(
    today: str | None = Query(default=None, description="Client local date (YYYY-MM-DD)"),
    week_offset: int = Query(default=0, le=0, description="Week offset (0 = current week, -1 = last week)"),
    period: Literal["week", "month"] = Query(default="week", description="View period: week or month"),
    month_offset: int = Query(default=0, le=0, description="Month offset (0 = current month, -1 = last month)"),
    category: str | None = Query(default=None),
    include_archived: bool = Query(default=False),
    archived_only: bool = Query(default=False),
    conn: sqlite3.Connection = Depends(get_db),
) -> list[HabitResponse]:
    """List habits with computed streaks, completion dates, and book progress for the selected period."""
    _, ref_date = _parse_today_param(today)
    period_day_objs = _resolve_period_dates(ref_date, period, week_offset, month_offset)
    habits, log_map = _fetch_habits_with_logs(
        conn,
        category=category,
        include_archived=include_archived,
        archived_only=archived_only,
    )
    habit_ids = [int(row["id"]) for row in habits]
    values_map, checked_map = _fetch_log_meta_by_habit(conn, habit_ids)
    slips_map = _fetch_slip_meta_by_habit(conn, habit_ids)
    rest_map = _fetch_rest_dates_by_habit(conn, habit_ids)

    return [
        _build_habit_response(
            row,
            log_map.get(row["id"], set()),
            period_day_objs,
            ref_date,
            meta_values=values_map.get(int(row["id"])),
            meta_checked=checked_map.get(int(row["id"])),
            meta_slips=slips_map.get(int(row["id"])),
            meta_rest=rest_map.get(int(row["id"])),
        )
        for row in habits
    ]


@app.post("/api/habits", response_model=HabitResponse, status_code=status.HTTP_201_CREATED)
def create_habit(
    payload: HabitCreate,
    today: str | None = Query(default=None),
    conn: sqlite3.Connection = Depends(get_db),
) -> HabitResponse:
    """Create a new positive, book, scheduled, milestone, counter, or checklist habit."""
    today_key, ref_date = _parse_today_param(today)
    now_iso = datetime.now().isoformat(timespec="seconds")
    if payload.habit_type == "milestone":
        cfg_dict: dict[str, object] = {
            "unit_label": payload.unit_label or "Lesson",
            "total_units": payload.total_units,
            "daily_goal_units": payload.daily_goal_units,
            "start_unit": payload.start_unit if payload.start_unit is not None else 1,
        }
    elif payload.habit_type == "counter":
        cfg_dict = {
            "daily_target": float(payload.daily_target),
            "step_size": float(payload.step_size if payload.step_size is not None else 1.0),
            "unit_label": payload.unit_label or "times",
        }
    elif payload.habit_type == "checklist":
        cfg_dict = {"items": payload.checklist_items or []}
    elif payload.habit_type == "clean_streak":
        cfg_dict = {"start_date": payload.start_date or today_key}
    elif payload.habit_type == "rating":
        cfg_dict = {
            "low_label": (payload.low_label or "Low").strip(),
            "high_label": (payload.high_label or "High").strip(),
        }
    else:
        cfg_dict = {}

    if (
        payload.sync_to_calendar
        or payload.reminder_time is not None
        or payload.duration_minutes != 30
        or payload.reminder_minutes_before != 0
    ):
        cfg_dict = _merge_calendar_config(
            cfg_dict,
            {
                "sync_to_calendar": payload.sync_to_calendar,
                "reminder_time": payload.reminder_time,
                "duration_minutes": payload.duration_minutes,
                "reminder_minutes_before": payload.reminder_minutes_before,
            },
        )
    config_json = _serialize_config_json(cfg_dict)
    cursor = conn.execute(
        """
        INSERT INTO habits (
            name, category, emoji, color, target_per_week,
            habit_type, total_pages, pages_per_day, starting_page,
            config_json, time_slot, sort_order, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            payload.name,
            payload.category,
            payload.emoji,
            payload.color,
            payload.target_per_week,
            payload.habit_type,
            payload.total_pages,
            payload.pages_per_day,
            payload.starting_page,
            config_json,
            payload.time_slot,
            payload.sort_order,
            now_iso,
        ),
    )
    habit_id = int(cursor.lastrowid)
    conn.commit()
    if payload.sync_to_calendar and payload.reminder_time:
        new_row = conn.execute("SELECT * FROM habits WHERE id = ?", (habit_id,)).fetchone()
        if new_row is not None:
            event_id = gcal_sync.sync_habit_event(_build_gcal_habit_row(new_row), reference_date=ref_date)
            if event_id:
                _set_habit_gcal_event_id(conn, habit_id, event_id)
    return _fetch_single_habit_response(conn, habit_id, today=today)


@app.post("/api/habits/reorder")
def reorder_habits(
    payload: HabitReorderRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    """Atomically update sort_order for active habits."""
    if payload.items is not None:
        order_pairs = [(int(item.habit_id), int(item.sort_order)) for item in payload.items]
    else:
        assert payload.habit_ids is not None
        order_pairs = [(int(hid), idx) for idx, hid in enumerate(payload.habit_ids)]

    try:
        conn.execute("BEGIN")
        habit_ids = [hid for hid, _ in order_pairs]
        placeholders = ",".join("?" for _ in habit_ids)
        rows = conn.execute(
            f"SELECT id FROM habits WHERE id IN ({placeholders}) AND archived_at IS NULL",
            habit_ids,
        ).fetchall()
        found_ids = {int(row["id"]) for row in rows}
        missing = [hid for hid in habit_ids if hid not in found_ids]
        if missing:
            conn.rollback()
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Active habit(s) not found: {missing}",
            )

        for hid, sort_order in order_pairs:
            conn.execute(
                "UPDATE habits SET sort_order = ? WHERE id = ? AND archived_at IS NULL",
                (sort_order, hid),
            )
        conn.commit()
    except HTTPException:
        raise
    except Exception:
        conn.rollback()
        raise

    return {
        "updated": len(order_pairs),
        "order": [{"id": hid, "sort_order": order} for hid, order in order_pairs],
    }


@app.patch("/api/habits/{habit_id}", response_model=HabitResponse)
def update_habit(
    habit_id: int,
    payload: HabitUpdate,
    today: str | None = Query(default=None),
    week_offset: int = Query(default=0, le=0),
    conn: sqlite3.Connection = Depends(get_db),
) -> HabitResponse:
    """Update editable fields on an active habit without altering completion logs."""
    row = conn.execute(
        "SELECT * FROM habits WHERE id = ?",
        (habit_id,),
    ).fetchone()
    if row is None or row["archived_at"] is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")

    updates = payload.model_dump(exclude_unset=True)
    existing_cfg = _parse_config_json(row["config_json"])
    old_cal_cfg = _extract_calendar_config(existing_cfg)
    cal_field_keys = (
        "sync_to_calendar",
        "reminder_time",
        "duration_minutes",
        "reminder_minutes_before",
    )
    cal_updates = {k: updates.pop(k) for k in cal_field_keys if k in updates}
    milestone_keys = ("unit_label", "total_units", "daily_goal_units", "start_unit")
    milestone_updates = {k: updates.pop(k) for k in milestone_keys if k in updates}
    counter_keys = ("daily_target", "step_size")
    counter_updates = {k: updates.pop(k) for k in counter_keys if k in updates}
    has_checklist_update = "checklist_items" in updates
    checklist_items_update = updates.pop("checklist_items", None)
    has_start_date_update = "start_date" in updates
    start_date_update = updates.pop("start_date", None)
    rating_keys = ("low_label", "high_label")
    rating_updates = {k: updates.pop(k) for k in rating_keys if k in updates}
    effective_type = updates.get("habit_type", row["habit_type"])

    if effective_type in ("positive", "scheduled"):
        if "habit_type" in updates:
            updates["total_pages"] = None
            updates["pages_per_day"] = None
            updates["starting_page"] = 1
            updates["config_json"] = None
    elif effective_type == "book":
        effective_total_pages = updates.get("total_pages", row["total_pages"])
        effective_pages_per_day = updates.get("pages_per_day", row["pages_per_day"])
        effective_starting_page = updates.get("starting_page", row["starting_page"] or 1)
        if effective_total_pages is None or int(effective_total_pages) <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="total_pages is required for book habits.",
            )
        if effective_pages_per_day is None or int(effective_pages_per_day) <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="pages_per_day is required for book habits.",
            )
        if int(effective_starting_page) < 1 or int(effective_starting_page) > int(effective_total_pages):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="starting_page must be between 1 and total_pages.",
            )
        updates["starting_page"] = int(effective_starting_page)
        if "habit_type" in updates:
            updates["config_json"] = None
    elif effective_type == "milestone":
        cfg = _parse_config_json(row["config_json"])
        for key, value in milestone_updates.items():
            cfg[key] = value
        unit_label = str(cfg.get("unit_label") or "Lesson").strip() or "Lesson"
        total_units = cfg.get("total_units")
        daily_goal_units = cfg.get("daily_goal_units")
        start_unit = cfg.get("start_unit")
        if total_units is None or int(total_units) <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="total_units is required for milestone habits.",
            )
        if daily_goal_units is None or int(daily_goal_units) <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="daily_goal_units is required for milestone habits.",
            )
        effective_start_unit = int(start_unit) if start_unit is not None else 1
        if effective_start_unit < 1 or effective_start_unit > int(total_units):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="start_unit must be between 1 and total_units.",
            )
        updates["config_json"] = json.dumps(
            {
                "unit_label": unit_label,
                "total_units": int(total_units),
                "daily_goal_units": int(daily_goal_units),
                "start_unit": effective_start_unit,
            }
        )
        if "habit_type" in updates:
            updates["total_pages"] = None
            updates["pages_per_day"] = None
            updates["starting_page"] = 1
    elif effective_type == "counter":
        cfg = _parse_config_json(row["config_json"])
        if "unit_label" in milestone_updates:
            cfg["unit_label"] = milestone_updates["unit_label"]
        for key, value in counter_updates.items():
            cfg[key] = value
        daily_target = cfg.get("daily_target")
        step_size = cfg.get("step_size")
        unit_label = str(cfg.get("unit_label") or "times").strip() or "times"
        if daily_target is None or float(daily_target) <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="daily_target is required for counter habits.",
            )
        effective_step = float(step_size) if step_size is not None else 1.0
        if effective_step <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="step_size must be greater than 0.",
            )
        updates["config_json"] = json.dumps(
            {
                "daily_target": float(daily_target),
                "step_size": effective_step,
                "unit_label": unit_label,
            }
        )
        if "habit_type" in updates:
            updates["total_pages"] = None
            updates["pages_per_day"] = None
            updates["starting_page"] = 1
    elif effective_type == "checklist":
        cfg = _parse_config_json(row["config_json"])
        raw_items = checklist_items_update if has_checklist_update else cfg.get("items")
        try:
            items = normalize_checklist_items(
                raw_items if isinstance(raw_items, list) else None
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc
        updates["config_json"] = json.dumps({"items": items})
        if "habit_type" in updates:
            updates["total_pages"] = None
            updates["pages_per_day"] = None
            updates["starting_page"] = 1
    elif effective_type == "clean_streak":
        cfg = _parse_config_json(row["config_json"])
        raw_start = start_date_update if has_start_date_update else cfg.get("start_date")
        effective_start_date = (
            str(raw_start).strip() if raw_start else str(row["created_at"])[:10]
        )
        try:
            parse_local_date(effective_start_date)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc
        updates["config_json"] = json.dumps({"start_date": effective_start_date})
        if "habit_type" in updates:
            updates["total_pages"] = None
            updates["pages_per_day"] = None
            updates["starting_page"] = 1
    elif effective_type == "rating":
        cfg = _parse_config_json(row["config_json"])
        for key, value in rating_updates.items():
            cfg[key] = value
        low_label = str(cfg.get("low_label") or "Low").strip() or "Low"
        high_label = str(cfg.get("high_label") or "High").strip() or "High"
        updates["config_json"] = json.dumps(
            {"low_label": low_label, "high_label": high_label}
        )
        if "habit_type" in updates:
            updates["total_pages"] = None
            updates["pages_per_day"] = None
            updates["starting_page"] = 1

    if "config_json" in updates or cal_updates:
        base_cfg = _parse_config_json(updates.get("config_json")) if "config_json" in updates else dict(existing_cfg)
        preserved_cal = {
            k: existing_cfg[k] for k in CALENDAR_CONFIG_KEYS if k in existing_cfg
        }
        merged_cfg = _merge_calendar_config(base_cfg, {**preserved_cal, **cal_updates})
        updates["config_json"] = _serialize_config_json(merged_cfg)

    if updates:
        assignments = ", ".join(f"{col} = ?" for col in updates)
        conn.execute(
            f"UPDATE habits SET {assignments} WHERE id = ?",
            [*updates.values(), habit_id],
        )
        conn.commit()

    updated_row = conn.execute("SELECT * FROM habits WHERE id = ?", (habit_id,)).fetchone()
    if updated_row is not None:
        _, ref_date = _parse_today_param(today)
        new_cal_cfg = _extract_calendar_config(_parse_config_json(updated_row["config_json"]))
        old_event_id = old_cal_cfg["gcal_event_id"]
        wants_sync = bool(new_cal_cfg["sync_to_calendar"]) and bool(new_cal_cfg["reminder_time"])

        if not wants_sync and old_event_id:
            if gcal_sync.delete_habit_event(str(old_event_id)):
                _set_habit_gcal_event_id(conn, habit_id, None)
        elif wants_sync and (
            cal_updates
            or "name" in updates
            or "emoji" in updates
            or "habit_type" in updates
        ):
            event_id = gcal_sync.sync_habit_event(
                _build_gcal_habit_row(updated_row),
                reference_date=ref_date,
            )
            if event_id and event_id != old_event_id:
                _set_habit_gcal_event_id(conn, habit_id, event_id)

    return _fetch_single_habit_response(conn, habit_id, today=today, week_offset=week_offset)


@app.post("/api/habits/{habit_id}/restore", response_model=HabitResponse)
def restore_habit(
    habit_id: int,
    today: str | None = Query(default=None),
    week_offset: int = Query(default=0, le=0),
    conn: sqlite3.Connection = Depends(get_db),
) -> HabitResponse:
    """Restore a soft-archived habit by clearing archived_at."""
    row = conn.execute(
        "SELECT id, archived_at FROM habits WHERE id = ?",
        (habit_id,),
    ).fetchone()
    if row is None or row["archived_at"] is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Archived habit not found.")

    conn.execute("UPDATE habits SET archived_at = NULL WHERE id = ?", (habit_id,))
    conn.commit()
    return _fetch_single_habit_response(conn, habit_id, today=today, week_offset=week_offset)


@app.delete("/api/habits/{habit_id}")
def delete_or_archive_habit(
    habit_id: int,
    permanent: bool = Query(default=False, description="Hard-delete habit and cascade completions"),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    """Soft-archive an active habit, or permanently delete it when permanent=true."""
    row = conn.execute(
        "SELECT id, archived_at, config_json FROM habits WHERE id = ?",
        (habit_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")

    cal_cfg = _extract_calendar_config(_parse_config_json(row["config_json"]))
    old_event_id = cal_cfg["gcal_event_id"]

    if permanent:
        if old_event_id:
            gcal_sync.delete_habit_event(str(old_event_id))
        conn.execute("DELETE FROM habits WHERE id = ?", (habit_id,))
        conn.commit()
        return {"deleted": True, "id": habit_id}

    if row["archived_at"] is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")

    if old_event_id:
        if gcal_sync.delete_habit_event(str(old_event_id)):
            _set_habit_gcal_event_id(conn, habit_id, None)

    now_iso = datetime.now().isoformat(timespec="seconds")
    conn.execute("UPDATE habits SET archived_at = ? WHERE id = ?", (now_iso, habit_id))
    conn.commit()
    return {"archived": True, "id": habit_id}


SUPPORTED_HABIT_TYPES = (
    "positive",
    "book",
    "scheduled",
    "milestone",
    "counter",
    "checklist",
    "clean_streak",
    "rating",
)


def _clean_streak_start_date(row: sqlite3.Row) -> str:
    """Resolve the effective YYYY-MM-DD start_date for a clean_streak habit row."""
    cfg = _parse_config_json(row["config_json"])
    raw_start = cfg.get("start_date")
    return str(raw_start).strip() if raw_start else str(row["created_at"])[:10]


def _compute_row_streaks(
    row: sqlite3.Row,
    dates: set[str],
    slips_map: dict[int, dict[str, str | None]],
    ref_date: date,
    rest_dates: set[str] | None = None,
):
    """Dispatch streak calculation based on habit_type."""
    habit_type = row["habit_type"]
    if habit_type == "scheduled":
        return calculate_scheduled_streaks(
            dates,
            reference_date=ref_date,
            weekly_target=int(row["target_per_week"]),
            rest_dates=rest_dates,
        )
    if habit_type == "clean_streak":
        start_date = _clean_streak_start_date(row)
        slip_date_set = set(slips_map.get(int(row["id"]), {}).keys())
        return calculate_clean_streaks(start_date, slip_date_set, ref_date, rest_dates=rest_dates)
    return calculate_streaks(dates, reference_date=ref_date, rest_dates=rest_dates)


def _is_completed_on_date(
    row: sqlite3.Row,
    day_key: str,
    today_key: str,
    all_logs: dict[int, set[str]],
    slips_map: dict[int, dict[str, str | None]],
) -> bool:
    """Return whether a habit counts as completed on day_key (matching widget parity)."""
    hid = int(row["id"])
    if row["habit_type"] == "clean_streak":
        if day_key > today_key:
            return False
        start_date = _clean_streak_start_date(row)
        if day_key < start_date:
            return False
        return day_key not in slips_map.get(hid, {})
    return day_key in all_logs.get(hid, set())


@app.get("/api/export")
def export_backup(conn: sqlite3.Connection = Depends(get_db)) -> JSONResponse:
    """Export categories, habits, completions, habit_log_meta, and medal_history as a JSON backup."""
    placeholders = ",".join("?" for _ in SUPPORTED_HABIT_TYPES)
    categories = [
        dict(row)
        for row in conn.execute(
            "SELECT id, name, label, created_at FROM categories ORDER BY id ASC"
        ).fetchall()
    ]
    habits = [
        dict(row)
        for row in conn.execute(
            f"SELECT * FROM habits WHERE habit_type IN ({placeholders}) ORDER BY sort_order ASC, id ASC",
            SUPPORTED_HABIT_TYPES,
        ).fetchall()
    ]
    completions = [
        dict(row)
        for row in conn.execute(
            "SELECT id, habit_id, completed_date, created_at FROM completions ORDER BY completed_date ASC, habit_id ASC"
        ).fetchall()
    ]
    habit_log_meta = [
        dict(row)
        for row in conn.execute(
            "SELECT id, habit_id, log_date, value, meta_json, updated_at FROM habit_log_meta ORDER BY log_date ASC, habit_id ASC"
        ).fetchall()
    ]
    medal_history = [
        dict(row)
        for row in conn.execute(
            """
            SELECT id, habit_id, habit_name, habit_emoji, habit_type, theme,
                   tier_id, material, threshold, first_unlocked_at, times_earned
            FROM medal_history
            ORDER BY id ASC
            """
        ).fetchall()
    ]
    now = datetime.now()
    payload = {
        "schema_version": 1,
        "exported_at": now.isoformat(timespec="seconds"),
        "categories": categories,
        "habits": habits,
        "completions": completions,
        "habit_log_meta": habit_log_meta,
        "medal_history": medal_history,
    }
    filename = f"orbit-habits-backup-{now.date().isoformat()}.json"
    return JSONResponse(
        content=payload,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/import", response_model=ImportBackupResponse)
def import_backup(
    payload: ImportBackupRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> ImportBackupResponse:
    """Atomically replace categories, habits, completions, and habit_log_meta from a JSON backup."""
    if payload.schema_version != 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported schema_version: {payload.schema_version}. Expected 1.",
        )

    now_iso = datetime.now().isoformat(timespec="seconds")
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("BEGIN")

        # Clear child-to-parent to satisfy foreign keys.
        conn.execute("DELETE FROM medal_history")
        conn.execute("DELETE FROM habit_log_meta")
        conn.execute("DELETE FROM completions")
        conn.execute("DELETE FROM habits")
        conn.execute("DELETE FROM categories")

        # Insert parent-to-child.
        for cat in payload.categories:
            name = cat.get("name")
            if not isinstance(name, str) or not name.strip():
                raise ValueError("Category missing valid 'name'.")
            label = cat.get("label")
            label_str = str(label).strip() if label is not None and str(label).strip() else name.strip()
            created_at = str(cat.get("created_at") or now_iso)
            cat_id = cat.get("id")
            if cat_id is not None:
                conn.execute(
                    "INSERT INTO categories (id, name, label, created_at) VALUES (?, ?, ?, ?)",
                    (int(cat_id), name.strip(), label_str, created_at),
                )
            else:
                conn.execute(
                    "INSERT INTO categories (name, label, created_at) VALUES (?, ?, ?)",
                    (name.strip(), label_str, created_at),
                )

        for habit in payload.habits:
            name = habit.get("name")
            if not isinstance(name, str) or not name.strip():
                raise ValueError("Habit missing valid 'name'.")
            habit_type = str(habit.get("habit_type") or "positive")
            if habit_type not in SUPPORTED_HABIT_TYPES:
                raise ValueError(f"Unsupported habit_type: {habit_type}")
            habit_id = habit.get("id")
            category = str(habit.get("category") or "Health")
            emoji = str(habit.get("emoji") or "🎯")
            color = str(habit.get("color") or "indigo")
            target_per_week = int(habit.get("target_per_week") if habit.get("target_per_week") is not None else 7)
            total_pages = int(habit["total_pages"]) if habit.get("total_pages") is not None else None
            pages_per_day = int(habit["pages_per_day"]) if habit.get("pages_per_day") is not None else None
            starting_page = int(habit.get("starting_page") if habit.get("starting_page") is not None else 1)
            config_json = habit.get("config_json")
            config_json_str = str(config_json) if config_json is not None else None
            raw_time_slot = habit.get("time_slot")
            time_slot = (
                str(raw_time_slot)
                if raw_time_slot in ("morning", "afternoon", "evening", "anytime")
                else "anytime"
            )
            sort_order = int(habit["sort_order"]) if habit.get("sort_order") is not None else 0
            created_at = str(habit.get("created_at") or now_iso)
            archived_at = str(habit["archived_at"]) if habit.get("archived_at") is not None else None
            if habit_id is not None:
                conn.execute(
                    """
                    INSERT INTO habits (
                        id, name, category, emoji, color, target_per_week,
                        habit_type, total_pages, pages_per_day, starting_page,
                        config_json, time_slot, sort_order, created_at, archived_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        int(habit_id),
                        name.strip(),
                        category,
                        emoji,
                        color,
                        target_per_week,
                        habit_type,
                        total_pages,
                        pages_per_day,
                        starting_page,
                        config_json_str,
                        time_slot,
                        sort_order,
                        created_at,
                        archived_at,
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO habits (
                        name, category, emoji, color, target_per_week,
                        habit_type, total_pages, pages_per_day, starting_page,
                        config_json, time_slot, sort_order, created_at, archived_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        name.strip(),
                        category,
                        emoji,
                        color,
                        target_per_week,
                        habit_type,
                        total_pages,
                        pages_per_day,
                        starting_page,
                        config_json_str,
                        time_slot,
                        sort_order,
                        created_at,
                        archived_at,
                    ),
                )

        for comp in payload.completions:
            habit_id = comp.get("habit_id")
            completed_date = comp.get("completed_date")
            if habit_id is None or not isinstance(completed_date, str):
                raise ValueError("Completion missing 'habit_id' or 'completed_date'.")
            parse_local_date(completed_date)
            created_at = str(comp.get("created_at") or now_iso)
            comp_id = comp.get("id")
            if comp_id is not None:
                conn.execute(
                    "INSERT INTO completions (id, habit_id, completed_date, created_at) VALUES (?, ?, ?, ?)",
                    (int(comp_id), int(habit_id), completed_date, created_at),
                )
            else:
                conn.execute(
                    "INSERT INTO completions (habit_id, completed_date, created_at) VALUES (?, ?, ?)",
                    (int(habit_id), completed_date, created_at),
                )

        for meta in payload.habit_log_meta:
            habit_id = meta.get("habit_id")
            log_date = meta.get("log_date")
            if habit_id is None or not isinstance(log_date, str):
                raise ValueError("habit_log_meta row missing 'habit_id' or 'log_date'.")
            parse_local_date(log_date)
            value = float(meta["value"]) if meta.get("value") is not None else None
            meta_json = meta.get("meta_json")
            meta_json_str = str(meta_json) if meta_json is not None else None
            updated_at = str(meta.get("updated_at") or now_iso)
            meta_id = meta.get("id")
            if meta_id is not None:
                conn.execute(
                    """
                    INSERT INTO habit_log_meta (id, habit_id, log_date, value, meta_json, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (int(meta_id), int(habit_id), log_date, value, meta_json_str, updated_at),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO habit_log_meta (habit_id, log_date, value, meta_json, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (int(habit_id), log_date, value, meta_json_str, updated_at),
                )

        for medal in payload.medal_history:
            habit_name = medal.get("habit_name")
            habit_type = str(medal.get("habit_type") or "positive")
            theme = str(medal.get("theme") or "orbit")
            tier_id = medal.get("tier_id")
            material = medal.get("material")
            threshold = medal.get("threshold")
            first_unlocked_at = medal.get("first_unlocked_at")
            if not isinstance(habit_name, str) or not habit_name.strip():
                raise ValueError("medal_history row missing valid 'habit_name'.")
            if not isinstance(tier_id, str) or not tier_id.strip():
                raise ValueError("medal_history row missing valid 'tier_id'.")
            if not isinstance(material, str) or not material.strip():
                raise ValueError("medal_history row missing valid 'material'.")
            if threshold is None:
                raise ValueError("medal_history row missing 'threshold'.")
            if not isinstance(first_unlocked_at, str):
                raise ValueError("medal_history row missing 'first_unlocked_at'.")
            parse_local_date(first_unlocked_at)
            raw_hid = medal.get("habit_id")
            medal_habit_id = int(raw_hid) if raw_hid is not None else None
            raw_emoji = medal.get("habit_emoji")
            medal_emoji = str(raw_emoji) if raw_emoji is not None else None
            times_earned = max(1, int(medal["times_earned"]) if medal.get("times_earned") is not None else 1)
            medal_id = medal.get("id")
            if medal_id is not None:
                conn.execute(
                    """
                    INSERT INTO medal_history (
                        id, habit_id, habit_name, habit_emoji, habit_type,
                        theme, tier_id, material, threshold, first_unlocked_at, times_earned
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        int(medal_id),
                        medal_habit_id,
                        habit_name.strip(),
                        medal_emoji,
                        habit_type,
                        theme,
                        tier_id.strip(),
                        material.strip(),
                        int(threshold),
                        first_unlocked_at,
                        times_earned,
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO medal_history (
                        habit_id, habit_name, habit_emoji, habit_type,
                        theme, tier_id, material, threshold, first_unlocked_at, times_earned
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        medal_habit_id,
                        habit_name.strip(),
                        medal_emoji,
                        habit_type,
                        theme,
                        tier_id.strip(),
                        material.strip(),
                        int(threshold),
                        first_unlocked_at,
                        times_earned,
                    ),
                )

        conn.commit()
    except (sqlite3.Error, ValueError, TypeError, KeyError) as exc:
        if conn.in_transaction:
            conn.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Import failed and was rolled back: {exc}",
        ) from exc

    return ImportBackupResponse(
        schema_version=payload.schema_version,
        categories_imported=len(payload.categories),
        habits_imported=len(payload.habits),
        completions_imported=len(payload.completions),
        habit_log_meta_imported=len(payload.habit_log_meta),
        medal_history_imported=len(payload.medal_history),
    )


@app.post("/api/logs", response_model=LogToggleResponse)
def toggle_log(
    payload: LogToggleRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> LogToggleResponse:
    """Idempotently toggle a positive or book habit completion for a local YYYY-MM-DD date."""
    ref_date = resolve_reference_date(payload.today)
    effective_date = payload.completed_date or ref_date.isoformat()
    target_date = parse_local_date(effective_date)
    if target_date > ref_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot log completions for future dates.",
        )

    habit = conn.execute(
        "SELECT id, habit_type FROM habits WHERE id = ? AND archived_at IS NULL",
        (payload.habit_id,),
    ).fetchone()
    if habit is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")
    if habit["habit_type"] in ("counter", "checklist", "clean_streak", "rating"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use the dedicated endpoint for this habit type.",
        )
    if habit["habit_type"] not in ("positive", "book", "scheduled", "milestone"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")

    existing = conn.execute(
        "SELECT id FROM completions WHERE habit_id = ? AND completed_date = ?",
        (payload.habit_id, effective_date),
    ).fetchone()

    if existing is not None:
        conn.execute("DELETE FROM completions WHERE id = ?", (existing["id"],))
        conn.commit()
        return LogToggleResponse(
            habit_id=payload.habit_id,
            completed_date=effective_date,
            completed=False,
        )

    now_iso = datetime.now().isoformat(timespec="seconds")
    conn.execute(
        "INSERT INTO completions (habit_id, completed_date, created_at) VALUES (?, ?, ?)",
        (payload.habit_id, effective_date, now_iso),
    )
    conn.commit()
    return LogToggleResponse(
        habit_id=payload.habit_id,
        completed_date=effective_date,
        completed=True,
    )


@app.post("/api/habits/{habit_id}/counter", response_model=CounterUpdateResponse)
def update_counter_log(
    habit_id: int,
    payload: CounterUpdateRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> CounterUpdateResponse:
    """Update a counter habit's daily value and sync its completions row."""
    row = conn.execute(
        "SELECT id, habit_type, config_json FROM habits WHERE id = ? AND archived_at IS NULL",
        (habit_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")
    if row["habit_type"] != "counter":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Habit is not a counter habit.",
        )

    ref_date = resolve_reference_date(payload.today)
    target_date_str = payload.date or ref_date.isoformat()
    if parse_local_date(target_date_str) > ref_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot log completions for future dates.",
        )

    cfg = _parse_config_json(row["config_json"])
    daily_target = float(cfg.get("daily_target") or 1.0)
    step_size = float(cfg.get("step_size") or 1.0)

    meta_row = conn.execute(
        "SELECT value FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
        (habit_id, target_date_str),
    ).fetchone()
    current_value = float(meta_row["value"]) if meta_row and meta_row["value"] is not None else 0.0

    if payload.value is not None:
        new_value = payload.value
    else:
        delta = payload.delta if payload.delta is not None else step_size
        new_value = current_value + delta
    new_value = max(0.0, round(float(new_value), 2))

    now_iso = datetime.now().isoformat(timespec="seconds")
    conn.execute(
        """
        INSERT INTO habit_log_meta (habit_id, log_date, value, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(habit_id, log_date) DO UPDATE SET
            value = excluded.value,
            updated_at = excluded.updated_at
        """,
        (habit_id, target_date_str, new_value, now_iso),
    )

    completed = new_value >= daily_target
    if completed:
        conn.execute(
            "INSERT OR IGNORE INTO completions (habit_id, completed_date, created_at) VALUES (?, ?, ?)",
            (habit_id, target_date_str, now_iso),
        )
    else:
        conn.execute(
            "DELETE FROM completions WHERE habit_id = ? AND completed_date = ?",
            (habit_id, target_date_str),
        )
    conn.commit()

    return CounterUpdateResponse(
        habit_id=habit_id,
        date=target_date_str,
        value=new_value,
        daily_target=daily_target,
        completed=completed,
        display_badge=format_counter_badge(new_value, daily_target),
    )


@app.post("/api/habits/{habit_id}/checklist", response_model=ChecklistUpdateResponse)
def update_checklist_log(
    habit_id: int,
    payload: ChecklistUpdateRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> ChecklistUpdateResponse:
    """Update a checklist habit's checked items for a date and sync its completions row."""
    row = conn.execute(
        "SELECT id, habit_type, config_json FROM habits WHERE id = ? AND archived_at IS NULL",
        (habit_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")
    if row["habit_type"] != "checklist":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Habit is not a checklist habit.",
        )

    ref_date = resolve_reference_date(payload.today)
    target_date_str = payload.date or ref_date.isoformat()
    if parse_local_date(target_date_str) > ref_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot log completions for future dates.",
        )

    cfg = _parse_config_json(row["config_json"])
    raw_items = cfg.get("items")
    items = [str(item) for item in raw_items] if isinstance(raw_items, list) else []
    total_items = len(items)

    meta_row = conn.execute(
        "SELECT meta_json FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
        (habit_id, target_date_str),
    ).fetchone()
    existing_meta: dict[str, object] = {}
    current_checked: set[int] = set()
    if meta_row and meta_row["meta_json"]:
        existing_meta = _parse_config_json(meta_row["meta_json"])
        raw_checked = existing_meta.get("checked")
        if isinstance(raw_checked, list):
            current_checked = {
                int(i)
                for i in raw_checked
                if isinstance(i, int) and not isinstance(i, bool) and 0 <= i < total_items
            }

    if payload.toggle_index is not None:
        idx = payload.toggle_index
        if idx < 0 or idx >= total_items:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="toggle_index out of range.",
            )
        if idx in current_checked:
            current_checked.remove(idx)
        else:
            current_checked.add(idx)
        next_checked = sorted(current_checked)
    elif payload.checked_indices is not None:
        for idx in payload.checked_indices:
            if idx < 0 or idx >= total_items:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="checked_indices contains an out-of-range index.",
                )
        next_checked = sorted(set(payload.checked_indices))
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide toggle_index or checked_indices.",
        )

    merged_meta = dict(existing_meta)
    merged_meta["checked"] = next_checked
    now_iso = datetime.now().isoformat(timespec="seconds")
    conn.execute(
        """
        INSERT INTO habit_log_meta (habit_id, log_date, meta_json, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(habit_id, log_date) DO UPDATE SET
            meta_json = excluded.meta_json,
            updated_at = excluded.updated_at
        """,
        (habit_id, target_date_str, json.dumps(merged_meta), now_iso),
    )

    completed = total_items > 0 and len(next_checked) == total_items
    if completed:
        conn.execute(
            "INSERT OR IGNORE INTO completions (habit_id, completed_date, created_at) VALUES (?, ?, ?)",
            (habit_id, target_date_str, now_iso),
        )
    else:
        conn.execute(
            "DELETE FROM completions WHERE habit_id = ? AND completed_date = ?",
            (habit_id, target_date_str),
        )
    conn.commit()

    return ChecklistUpdateResponse(
        habit_id=habit_id,
        date=target_date_str,
        checked_indices=next_checked,
        total_items=total_items,
        completed=completed,
        display_badge=format_checklist_badge(len(next_checked), total_items),
    )


@app.post("/api/habits/{habit_id}/slip", response_model=SlipUpdateResponse)
def update_slip_log(
    habit_id: int,
    payload: SlipUpdateRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> SlipUpdateResponse:
    """Log or remove a slip for a clean_streak habit and return recomputed streaks."""
    row = conn.execute(
        "SELECT id, habit_type, config_json, created_at FROM habits WHERE id = ? AND archived_at IS NULL",
        (habit_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")
    if row["habit_type"] != "clean_streak":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Habit is not a clean_streak habit.",
        )

    ref_date = resolve_reference_date(payload.today)
    target_date_str = payload.date or ref_date.isoformat()
    if parse_local_date(target_date_str) > ref_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot log completions for future dates.",
        )

    clean_note: str | None = None
    now_iso = datetime.now().isoformat(timespec="seconds")
    meta_row = conn.execute(
        "SELECT value, meta_json FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
        (habit_id, target_date_str),
    ).fetchone()
    existing_meta = _parse_config_json(meta_row["meta_json"]) if meta_row and meta_row["meta_json"] else {}

    if payload.is_slip:
        clean_note = payload.note.strip() if payload.note and payload.note.strip() else None
        merged_meta = dict(existing_meta)
        merged_meta["slip"] = True
        merged_meta["note"] = clean_note
        conn.execute(
            """
            INSERT INTO habit_log_meta (habit_id, log_date, value, meta_json, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(habit_id, log_date) DO UPDATE SET
                value = excluded.value,
                meta_json = excluded.meta_json,
                updated_at = excluded.updated_at
            """,
            (
                habit_id,
                target_date_str,
                1.0,
                json.dumps(merged_meta),
                now_iso,
            ),
        )
    else:
        merged_meta = dict(existing_meta)
        merged_meta.pop("slip", None)
        merged_meta.pop("note", None)
        if not merged_meta:
            conn.execute(
                "DELETE FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
                (habit_id, target_date_str),
            )
        else:
            conn.execute(
                "UPDATE habit_log_meta SET value = NULL, meta_json = ?, updated_at = ? WHERE habit_id = ? AND log_date = ?",
                (json.dumps(merged_meta), now_iso, habit_id, target_date_str),
            )
    conn.commit()

    cfg = _parse_config_json(row["config_json"])
    raw_start = cfg.get("start_date")
    start_date = str(raw_start).strip() if raw_start else str(row["created_at"])[:10]
    slips_map = _fetch_slip_meta_by_habit(conn, [habit_id])
    rest_map = _fetch_rest_dates_by_habit(conn, [habit_id])
    slip_date_set = set(slips_map.get(habit_id, {}).keys())
    streaks = calculate_clean_streaks(
        start_date, slip_date_set, ref_date, rest_dates=rest_map.get(habit_id)
    )

    return SlipUpdateResponse(
        habit_id=habit_id,
        date=target_date_str,
        is_slip=payload.is_slip,
        note=clean_note if payload.is_slip else None,
        current_streak=streaks.current,
        best_streak=streaks.best,
        display_badge=f"{streaks.current}d",
    )


@app.post("/api/habits/{habit_id}/rating", response_model=RatingUpdateResponse)
def update_rating_log(
    habit_id: int,
    payload: RatingUpdateRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> RatingUpdateResponse:
    """Set or clear a 1-5 daily rating and sync its completions row."""
    row = conn.execute(
        "SELECT id, habit_type FROM habits WHERE id = ? AND archived_at IS NULL",
        (habit_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")
    if row["habit_type"] != "rating":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Habit is not a rating habit.",
        )

    ref_date = resolve_reference_date(payload.today)
    target_date_str = payload.date or ref_date.isoformat()
    if parse_local_date(target_date_str) > ref_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot log completions for future dates.",
        )

    now_iso = datetime.now().isoformat(timespec="seconds")
    if payload.value is None:
        meta_row = conn.execute(
            "SELECT meta_json FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
            (habit_id, target_date_str),
        ).fetchone()
        existing_meta = (
            _parse_config_json(meta_row["meta_json"])
            if meta_row and meta_row["meta_json"]
            else {}
        )
        if existing_meta:
            conn.execute(
                "UPDATE habit_log_meta SET value = NULL, updated_at = ? WHERE habit_id = ? AND log_date = ?",
                (now_iso, habit_id, target_date_str),
            )
        else:
            conn.execute(
                "DELETE FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
                (habit_id, target_date_str),
            )
        conn.execute(
            "DELETE FROM completions WHERE habit_id = ? AND completed_date = ?",
            (habit_id, target_date_str),
        )
        completed = False
    else:
        conn.execute(
            """
            INSERT INTO habit_log_meta (habit_id, log_date, value, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(habit_id, log_date) DO UPDATE SET
                value = excluded.value,
                updated_at = excluded.updated_at
            """,
            (habit_id, target_date_str, float(payload.value), now_iso),
        )
        conn.execute(
            "INSERT OR IGNORE INTO completions (habit_id, completed_date, created_at) VALUES (?, ?, ?)",
            (habit_id, target_date_str, now_iso),
        )
        completed = True
    conn.commit()

    return RatingUpdateResponse(
        habit_id=habit_id,
        date=target_date_str,
        value=payload.value,
        completed=completed,
        display_badge=format_rating_badge(payload.value),
    )


def _set_habit_rest_day(
    conn: sqlite3.Connection,
    habit_id: int,
    target_date_str: str,
    active: bool,
    now_iso: str,
) -> bool:
    """Upsert or clear meta.rest_day for a habit/date without clobbering other metadata.

    Returns True when the effective rest state actually changed.
    """
    meta_row = conn.execute(
        "SELECT value, meta_json FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
        (habit_id, target_date_str),
    ).fetchone()
    existing_value = meta_row["value"] if meta_row is not None else None
    existing_meta = (
        _parse_config_json(meta_row["meta_json"])
        if meta_row and meta_row["meta_json"]
        else {}
    )
    was_rest = existing_meta.get("rest_day") is True

    merged_meta = dict(existing_meta)
    if active:
        merged_meta["rest_day"] = True
        conn.execute(
            """
            INSERT INTO habit_log_meta (habit_id, log_date, value, meta_json, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(habit_id, log_date) DO UPDATE SET
                meta_json = excluded.meta_json,
                updated_at = excluded.updated_at
            """,
            (habit_id, target_date_str, existing_value, json.dumps(merged_meta), now_iso),
        )
    elif meta_row is not None:
        merged_meta.pop("rest_day", None)
        if existing_value is None and not merged_meta:
            conn.execute(
                "DELETE FROM habit_log_meta WHERE habit_id = ? AND log_date = ?",
                (habit_id, target_date_str),
            )
        else:
            conn.execute(
                "UPDATE habit_log_meta SET meta_json = ?, updated_at = ? WHERE habit_id = ? AND log_date = ?",
                (
                    json.dumps(merged_meta) if merged_meta else None,
                    now_iso,
                    habit_id,
                    target_date_str,
                ),
            )

    return was_rest != active


@app.post("/api/habits/{habit_id}/rest-day", response_model=RestDayUpdateResponse)
def update_rest_day(
    habit_id: int,
    payload: RestDayUpdateRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> RestDayUpdateResponse:
    """Toggle a neutral rest/freeze day in habit_log_meta without clobbering other metadata."""
    row = conn.execute(
        "SELECT * FROM habits WHERE id = ? AND archived_at IS NULL",
        (habit_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")

    try:
        ref_date = resolve_reference_date(payload.today)
        target_date_obj = parse_local_date(payload.date)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    if target_date_obj > ref_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot set rest day for future dates.",
        )
    target_date_str = target_date_obj.isoformat()

    now_iso = datetime.now().isoformat(timespec="seconds")
    _set_habit_rest_day(conn, habit_id, target_date_str, payload.active, now_iso)
    conn.commit()

    logs = conn.execute(
        "SELECT completed_date FROM completions WHERE habit_id = ?",
        (habit_id,),
    ).fetchall()
    all_dates = {str(log["completed_date"]) for log in logs}
    slips_map = _fetch_slip_meta_by_habit(conn, [habit_id])
    rest_map = _fetch_rest_dates_by_habit(conn, [habit_id])
    rest_set = rest_map.get(habit_id, set())
    streaks = _compute_row_streaks(row, all_dates, slips_map, ref_date, rest_dates=rest_set)
    streak_unit: Literal["days", "weeks"] = (
        "weeks" if row["habit_type"] == "scheduled" else "days"
    )

    return RestDayUpdateResponse(
        habit_id=habit_id,
        date=target_date_str,
        active=payload.active,
        rest_dates=sorted(rest_set),
        current_streak=streaks.current,
        best_streak=streaks.best,
        streak_unit=streak_unit,
        display_badge="Rest" if payload.active and target_date_str == ref_date.isoformat() else None,
    )


@app.post("/api/logs/rest-day-all", response_model=RestDayAllResponse)
def update_rest_day_all(
    payload: RestDayAllRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> RestDayAllResponse:
    """Toggle a neutral rest/freeze day across all active (non-archived) habits."""
    try:
        ref_date = resolve_reference_date(payload.today)
        target_date_str = payload.date or ref_date.isoformat()
        target_date_obj = parse_local_date(target_date_str)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    if target_date_obj > ref_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot set rest day for future dates.",
        )
    normalized_date = target_date_obj.isoformat()
    now_iso = datetime.now().isoformat(timespec="seconds")

    rows = conn.execute("SELECT id FROM habits WHERE archived_at IS NULL").fetchall()
    updated_count = 0
    for row in rows:
        if _set_habit_rest_day(conn, int(row["id"]), normalized_date, payload.active, now_iso):
            updated_count += 1
    conn.commit()

    return RestDayAllResponse(
        date=normalized_date,
        active=payload.active,
        updated_count=updated_count,
    )


@app.post("/api/logs/complete-all", response_model=CompleteAllTodayResponse)
def complete_all_today(
    payload: CompleteAllTodayRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> CompleteAllTodayResponse:
    """Mark all active manual check-in habits complete for today."""
    ref_date = resolve_reference_date(payload.today)
    today_key = ref_date.isoformat()

    habits, log_map = _fetch_habits_with_logs(conn, category=payload.category)
    rest_map = _fetch_rest_dates_by_habit(conn, [int(row["id"]) for row in habits])
    now_iso = datetime.now().isoformat(timespec="seconds")

    added = 0
    for row in habits:
        if row["habit_type"] in ("counter", "checklist", "clean_streak", "rating"):
            continue
        hid = int(row["id"])
        if _is_rest_on_date(hid, today_key, rest_map):
            continue
        if today_key not in log_map.get(hid, set()):
            conn.execute(
                "INSERT OR IGNORE INTO completions (habit_id, completed_date, created_at) VALUES (?, ?, ?)",
                (hid, today_key, now_iso),
            )
            added += 1
    conn.commit()
    return CompleteAllTodayResponse(completed_date=today_key, added_count=added)


@app.get("/api/stats", response_model=StatsResponse)
def get_stats(
    today: str | None = Query(default=None, description="Client local date (YYYY-MM-DD)"),
    week_offset: int = Query(default=0, le=0, description="Week offset (0 = current week)"),
    period: Literal["week", "month"] = Query(default="week", description="View period: week or month"),
    month_offset: int = Query(default=0, le=0, description="Month offset (0 = current month)"),
    category: str | None = Query(default=None),
    conn: sqlite3.Connection = Depends(get_db),
) -> StatsResponse:
    """Compute dashboard KPIs, period completion rates, and per-habit streak momentum."""
    today_key, ref_date = _parse_today_param(today)
    period_days = _resolve_period_dates(ref_date, period, week_offset, month_offset)
    period_keys = [d.isoformat() for d in period_days]
    days_in_period = len(period_days)

    all_habits, all_logs = _fetch_habits_with_logs(conn, category=None)
    all_habit_ids = [int(row["id"]) for row in all_habits]
    slips_map = _fetch_slip_meta_by_habit(conn, all_habit_ids)
    rest_map = _fetch_rest_dates_by_habit(conn, all_habit_ids)

    if category and category != "All":
        chart_habits = [h for h in all_habits if h["category"] == category]
    else:
        chart_habits = all_habits

    active_today_habits = [
        h for h in all_habits if not _is_rest_on_date(int(h["id"]), today_key, rest_map)
    ]
    today_total = len(active_today_habits)
    today_completed = sum(
        1
        for h in active_today_habits
        if _is_completed_on_date(h, today_key, today_key, all_logs, slips_map)
    )
    today_pct = round((today_completed / today_total) * 100) if today_total > 0 else 0

    weekly_checks = 0
    weekly_target_total = 0
    top_active_streak = 0
    top_active_habit = "Start logging today"
    top_best_streak = 0
    top_best_habit = "Personal best streak"

    for row in all_habits:
        hid = int(row["id"])
        dates = all_logs.get(hid, set())
        rest_set = rest_map.get(hid, set())
        rested_in_period = sum(1 for k in period_keys if k in rest_set)
        target = (
            prorate_monthly_target(row["target_per_week"], days_in_period)
            if period == "month"
            else row["target_per_week"]
        )
        weekly_target_total += max(0, target - rested_in_period)
        weekly_checks += sum(
            1
            for k in period_keys
            if k not in rest_set and _is_completed_on_date(row, k, today_key, all_logs, slips_map)
        )

        streaks = _compute_row_streaks(row, dates, slips_map, ref_date, rest_dates=rest_set)
        if streaks.current > top_active_streak:
            top_active_streak = streaks.current
            top_active_habit = f"{row['emoji']} {row['name']}"
        if streaks.best > top_best_streak:
            top_best_streak = streaks.best
            top_best_habit = f"{row['emoji']} {row['name']}"

    weekly_pct = (
        min(100, round((weekly_checks / weekly_target_total) * 100))
        if weekly_target_total > 0
        else 0
    )

    daily_rates: list[DailyRate] = []
    perfect_days = 0
    sum_pct = 0
    counted_days = 0

    for idx, day_obj in enumerate(period_days):
        day_key = day_obj.isoformat()
        is_future = day_key > today_key
        is_today = day_key == today_key
        day_habits = [
            h for h in chart_habits if not _is_rest_on_date(int(h["id"]), day_key, rest_map)
        ]
        day_total = len(day_habits)
        completed_count = sum(
            1
            for h in day_habits
            if _is_completed_on_date(h, day_key, today_key, all_logs, slips_map)
        )
        rate = round((completed_count / day_total) * 100) if day_total > 0 else 0

        if rate == 100 and day_total > 0 and not is_future:
            perfect_days += 1
        if not is_future:
            sum_pct += rate
            counted_days += 1

        daily_rates.append(
            DailyRate(
                date=day_key,
                day_label=str(day_obj.day) if period == "month" else SHORT_DAY_NAMES[idx],
                completed_count=completed_count,
                total_habits=day_total,
                rate=rate,
                is_future=is_future,
                is_today=is_today,
            )
        )

    daily_avg_pct = round(sum_pct / counted_days) if counted_days > 0 else 0

    habit_streaks: list[HabitStreakItem] = []
    for row in chart_habits:
        hid = int(row["id"])
        streaks = _compute_row_streaks(
            row, all_logs.get(hid, set()), slips_map, ref_date, rest_dates=rest_map.get(hid)
        )
        habit_streaks.append(
            HabitStreakItem(
                id=row["id"],
                name=row["name"],
                emoji=row["emoji"],
                color=row["color"],
                current_streak=streaks.current,
                best_streak=streaks.best,
            )
        )
    habit_streaks.sort(key=lambda item: (item.current_streak, item.best_streak), reverse=True)

    return StatsResponse(
        period=period,
        today=today_key,
        week_start=period_keys[0],
        week_end=period_keys[-1],
        today_completed=today_completed,
        today_total=today_total,
        today_pct=today_pct,
        weekly_checks=weekly_checks,
        weekly_target_total=weekly_target_total,
        weekly_pct=weekly_pct,
        perfect_days=perfect_days,
        daily_avg_pct=daily_avg_pct,
        top_active_streak=top_active_streak,
        top_active_habit=top_active_habit,
        top_best_streak=top_best_streak,
        top_best_habit=top_best_habit,
        daily_rates=daily_rates,
        habit_streaks=habit_streaks,
    )


@app.get("/api/categories", response_model=list[CategoryResponse])
def list_categories(conn: sqlite3.Connection = Depends(get_db)) -> list[CategoryResponse]:
    """List habit categories ordered by creation."""
    rows = conn.execute(
        "SELECT id, name, label, created_at FROM categories ORDER BY id ASC"
    ).fetchall()
    return [CategoryResponse(**dict(r)) for r in rows]


@app.post("/api/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    conn: sqlite3.Connection = Depends(get_db),
) -> CategoryResponse:
    """Create a custom category while enforcing a strict maximum of 5 categories."""
    count = conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
    if count >= MAX_CATEGORIES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum of {MAX_CATEGORIES} categories reached.",
        )

    existing = conn.execute(
        "SELECT id FROM categories WHERE LOWER(name) = LOWER(?)",
        (payload.name,),
    ).fetchone()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Category '{payload.name}' already exists.",
        )

    now_iso = datetime.now().isoformat(timespec="seconds")
    label = payload.label or payload.name
    cursor = conn.execute(
        "INSERT INTO categories (name, label, created_at) VALUES (?, ?, ?)",
        (payload.name, label, now_iso),
    )
    conn.commit()
    row = conn.execute(
        "SELECT id, name, label, created_at FROM categories WHERE id = ?",
        (cursor.lastrowid,),
    ).fetchone()
    return CategoryResponse(**dict(row))


@app.delete("/api/categories/{category_id}")
def delete_category(
    category_id: int,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict[str, int | str]:
    """Delete a category, safely reassigning its habits to another remaining category."""
    cat_row = conn.execute(
        "SELECT id, name FROM categories WHERE id = ?",
        (category_id,),
    ).fetchone()
    if not cat_row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Category not found.",
        )

    fallback = conn.execute(
        "SELECT id, name FROM categories WHERE id != ? ORDER BY id ASC LIMIT 1",
        (category_id,),
    ).fetchone()
    if not fallback:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete the last remaining category.",
        )

    reassigned = conn.execute(
        "UPDATE habits SET category = ? WHERE LOWER(category) = LOWER(?)",
        (fallback["name"], cat_row["name"]),
    ).rowcount
    conn.execute("DELETE FROM categories WHERE id = ?", (category_id,))
    conn.commit()
    return {
        "deleted_id": int(cat_row["id"]),
        "name": str(cat_row["name"]),
        "reassigned_to": str(fallback["name"]),
        "reassigned_count": int(reassigned),
    }


@app.get("/api/widget/summary", response_model=WidgetSummaryResponse)
def get_widget_summary(
    response: Response,
    today: str | None = Query(default=None, description="Client local date (YYYY-MM-DD)"),
    limit: int = Query(default=12, ge=1, le=20, description="Max habits to return"),
    conn: sqlite3.Connection = Depends(get_db),
) -> WidgetSummaryResponse:
    """Return a lightweight read-only daily summary for the Scriptable widget."""
    today_key, ref_date = _parse_today_param(today)
    all_habits, all_logs = _fetch_habits_with_logs(conn, category=None)
    habit_ids = [int(row["id"]) for row in all_habits]
    values_map, checked_map = _fetch_log_meta_by_habit(conn, habit_ids)
    slips_map = _fetch_slip_meta_by_habit(conn, habit_ids)
    rest_map = _fetch_rest_dates_by_habit(conn, habit_ids)

    items: list[WidgetHabitItem] = []
    today_completed = 0
    today_total = 0
    top_streak = 0
    top_streak_unit: Literal["d", "w"] = "d"
    top_streak_habit: str | None = None
    top_streak_rank: tuple[int, int, int] = (0, 0, 0)

    current_week_keys = {d.isoformat() for d in get_week_dates(ref_date, 0)}

    for row in all_habits:
        hid = row["id"]
        dates = all_logs.get(hid, set())
        rest_set = rest_map.get(int(hid), set())
        is_rest_today = today_key in rest_set
        raw_type = row["habit_type"]
        habit_type = (
            raw_type
            if raw_type in (
                "positive",
                "book",
                "scheduled",
                "milestone",
                "counter",
                "checklist",
                "clean_streak",
                "rating",
            )
            else "positive"
        )
        completed_today = today_key in dates
        streak_unit: Literal["days", "weeks"] = "days"
        display_badge: str | None = None
        book_progress = None
        is_finished = False

        if habit_type == "scheduled":
            streak_unit = "weeks"
            target_per_week = int(row["target_per_week"])
            streaks = calculate_scheduled_streaks(
                dates,
                reference_date=ref_date,
                weekly_target=target_per_week,
                rest_dates=rest_set,
            )
            week_completed = sum(1 for d in dates if d in current_week_keys)
            display_badge = f"{week_completed}/{target_per_week} wk"
        elif habit_type == "clean_streak":
            cfg = _parse_config_json(row["config_json"])
            raw_start = cfg.get("start_date")
            start_date = str(raw_start).strip() if raw_start else str(row["created_at"])[:10]
            slip_date_set = set(slips_map.get(int(hid), {}).keys())
            streaks = calculate_clean_streaks(
                start_date, slip_date_set, ref_date, rest_dates=rest_set
            )
            completed_today = today_key not in slip_date_set
            display_badge = f"{streaks.current}d"
        else:
            streaks = calculate_streaks(dates, reference_date=ref_date, rest_dates=rest_set)

        # Rank active streaks by day-equivalent (weeks * 7 vs days) so raw week counts
        # are not compared ambiguously against days; break ties by raw streak, then lower id.
        if streaks.current > 0:
            candidate_unit: Literal["d", "w"] = "w" if streak_unit == "weeks" else "d"
            candidate_rank = (
                streaks.current * (7 if candidate_unit == "w" else 1),
                streaks.current,
                -int(hid),
            )
            if top_streak_habit is None or candidate_rank > top_streak_rank:
                top_streak_rank = candidate_rank
                top_streak = streaks.current
                top_streak_unit = candidate_unit
                top_streak_habit = str(row["name"])

        if habit_type == "book":
            book_progress = compute_book_progress(
                dates,
                today_key,
                row["total_pages"],
                row["pages_per_day"],
                int(row["starting_page"] or 1),
            )
            is_finished = book_progress.is_finished
            display_badge = book_progress.book_range_label
        elif habit_type == "milestone":
            cfg = _parse_config_json(row["config_json"])
            raw_label = cfg.get("unit_label")
            unit_label = str(raw_label).strip() if raw_label else "Lesson"
            raw_total = cfg.get("total_units")
            raw_goal = cfg.get("daily_goal_units")
            raw_start = cfg.get("start_unit")
            mp = compute_progress_range(
                dates,
                today_key,
                int(raw_total) if raw_total is not None else None,
                int(raw_goal) if raw_goal is not None else None,
                int(raw_start) if raw_start is not None else 1,
                finished_label="Completed",
                range_prefix=unit_label,
            )
            is_finished = mp.is_finished
            display_badge = format_milestone_badge(
                unit_label, mp.book_start_page, mp.book_end_page, is_finished
            )
        elif habit_type == "counter":
            cfg = _parse_config_json(row["config_json"])
            daily_target = float(cfg.get("daily_target") or 1.0)
            today_value = float(values_map.get(int(hid), {}).get(today_key, 0.0))
            display_badge = format_counter_badge(today_value, daily_target)
        elif habit_type == "checklist":
            cfg = _parse_config_json(row["config_json"])
            raw_items = cfg.get("items")
            item_count = len(raw_items) if isinstance(raw_items, list) else 0
            checked_today = [
                i
                for i in checked_map.get(int(hid), {}).get(today_key, [])
                if 0 <= i < item_count
            ]
            display_badge = format_checklist_badge(len(checked_today), item_count)
        elif habit_type == "rating":
            raw_val = values_map.get(int(hid), {}).get(today_key)
            today_rating = (
                int(round(raw_val))
                if raw_val is not None and 1 <= int(round(raw_val)) <= 5
                else None
            )
            completed_today = today_rating is not None
            display_badge = format_rating_badge(today_rating)

        if is_rest_today:
            display_badge = "Rest"
        else:
            today_total += 1
            if completed_today:
                today_completed += 1

        items.append(
            WidgetHabitItem(
                id=int(hid),
                name=row["name"],
                emoji=row["emoji"],
                color=row["color"],
                habit_type=habit_type,  # type: ignore[arg-type]
                completed_today=completed_today,
                current_streak=streaks.current,
                streak_unit=streak_unit,
                display_badge=display_badge,
                book_range_label=book_progress.book_range_label if book_progress else None,
                pages_read=book_progress.pages_read if book_progress else None,
                total_pages=row["total_pages"] if habit_type == "book" else None,
                is_finished=is_finished,
            )
        )

    today_pct = round((today_completed / today_total) * 100) if today_total > 0 else 0
    remaining_count = today_total - today_completed

    items.sort(key=lambda item: (item.completed_today, -item.current_streak, item.id))

    evaluated_badges, visual_state_eval, _ = _evaluate_badges_from_rows(
        all_habits, all_logs, values_map, slips_map, rest_map, ref_date
    )
    featured = [BadgeItem(**asdict(b)) for b in select_featured_badges(evaluated_badges, limit=4)]
    visual_state = VisualState(**asdict(visual_state_eval))

    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"

    return WidgetSummaryResponse(
        date=today_key,
        today_completed=today_completed,
        today_total=today_total,
        today_pct=today_pct,
        remaining_count=remaining_count,
        top_streak=top_streak,
        top_streak_unit=top_streak_unit,
        top_streak_habit=top_streak_habit,
        habits=items[:limit],
        visual_state=visual_state,
        featured_badges=featured,
    )


def _evaluate_badges_from_rows(
    all_habits: list[sqlite3.Row],
    all_logs: dict[int, set[str]],
    values_map: dict[int, dict[str, float]],
    slips_map: dict[int, dict[str, str | None]],
    rest_map: dict[int, set[str]],
    ref_date: date,
):
    """Evaluate all habit badges, visual integrity state, and summary from loaded rows."""
    today_key = ref_date.isoformat()
    evaluated = []
    today_completed = 0
    today_total = 0
    rested_today_count = 0

    for row in all_habits:
        hid = int(row["id"])
        raw_type = row["habit_type"]
        habit_type = (
            raw_type
            if raw_type in (
                "positive",
                "book",
                "scheduled",
                "milestone",
                "counter",
                "checklist",
                "clean_streak",
                "rating",
            )
            else "positive"
        )
        dates = all_logs.get(hid, set())
        rest_set = rest_map.get(hid, set())
        slips = slips_map.get(hid, {})
        slip_date_set = set(slips.keys())
        is_rest_today = today_key in rest_set

        start_date_str: str | None = None
        if habit_type == "clean_streak":
            cfg = _parse_config_json(row["config_json"])
            raw_start = cfg.get("start_date")
            start_date_str = str(raw_start).strip() if raw_start else str(row["created_at"])[:10]
            completed_today = today_key not in slip_date_set
        elif habit_type == "rating":
            raw_val = values_map.get(hid, {}).get(today_key)
            completed_today = raw_val is not None and 1 <= int(round(raw_val)) <= 5
        else:
            completed_today = today_key in dates

        if is_rest_today:
            rested_today_count += 1
        else:
            today_total += 1
            if completed_today:
                today_completed += 1

        evaluated.append(
            evaluate_habit_badge(
                habit_id=hid,
                name=str(row["name"]),
                emoji=str(row["emoji"]),
                color=str(row["color"]),
                habit_type=habit_type,
                completed_dates=dates,
                ref_date=ref_date,
                rest_dates=rest_set,
                slip_dates=slip_date_set,
                start_date_str=start_date_str,
                weekly_target=int(row["target_per_week"]),
            )
        )

    visual_state = compute_visual_state(
        evaluated, today_completed, today_total, rested_today_count
    )
    summary = summarize_badges(evaluated)
    return evaluated, visual_state, summary


def _evaluate_badges(conn: sqlite3.Connection, ref_date: date):
    """Load active habits and compute automaticity badges, visual state, and summary."""
    all_habits, all_logs = _fetch_habits_with_logs(conn, category=None)
    habit_ids = [int(row["id"]) for row in all_habits]
    values_map, _ = _fetch_log_meta_by_habit(conn, habit_ids)
    slips_map = _fetch_slip_meta_by_habit(conn, habit_ids)
    rest_map = _fetch_rest_dates_by_habit(conn, habit_ids)
    return _evaluate_badges_from_rows(
        all_habits, all_logs, values_map, slips_map, rest_map, ref_date
    )


def _sync_medal_history(
    conn: sqlite3.Connection,
    evaluated_badges,
    ref_date_iso: str,
    *,
    all_logs: dict[int, set[str]] | None = None,
    slips_map: dict[int, dict[str, str | None]] | None = None,
    rest_map: dict[int, set[str]] | None = None,
    habits_by_id: dict[int, sqlite3.Row] | None = None,
) -> None:
    """Idempotently upsert qualifying automaticity medals and comeback pins into medal_history."""
    if not evaluated_badges:
        return

    ref_date = parse_local_date(ref_date_iso)
    habit_ids = [b.habit_id for b in evaluated_badges]
    placeholders = ",".join("?" for _ in habit_ids)
    existing_rows = conn.execute(
        f"""
        SELECT habit_id, tier_id, habit_name, habit_emoji, habit_type, theme,
               material, threshold, times_earned
        FROM medal_history
        WHERE habit_id IN ({placeholders})
        """,
        habit_ids,
    ).fetchall()
    existing_map: dict[tuple[int, str], sqlite3.Row] = {
        (int(row["habit_id"]), str(row["tier_id"])): row for row in existing_rows
    }

    changed = False
    for badge in evaluated_badges:
        desired: list[tuple[str, str, int]] = [
            (tier.tier_id, tier.material, tier.threshold)
            for tier in qualifying_tiers_for_badge(badge)
        ]
        if badge.comeback_progress >= COMEBACK_THRESHOLD:
            desired.append((COMEBACK_TIER_ID, COMEBACK_MATERIAL, COMEBACK_THRESHOLD))

        if not desired:
            continue

        comp_dates = (all_logs or {}).get(badge.habit_id, set())
        rest_dates = (rest_map or {}).get(badge.habit_id, set())
        slip_dates = set((slips_map or {}).get(badge.habit_id, {}).keys())
        start_date_str: str | None = None
        if badge.habit_type == "clean_streak" and habits_by_id and badge.habit_id in habits_by_id:
            row = habits_by_id[badge.habit_id]
            cfg = _parse_config_json(row["config_json"])
            raw_start = cfg.get("start_date")
            start_date_str = str(raw_start).strip() if raw_start else str(row["created_at"])[:10]

        for tier_id, material, threshold in desired:
            computed_cycles = compute_tier_earned_cycles(
                habit_type=badge.habit_type,
                tier_id=tier_id,
                threshold=threshold,
                completed_dates=comp_dates,
                ref_date=ref_date,
                rest_dates=rest_dates,
                slip_dates=slip_dates,
                start_date_str=start_date_str,
            )
            key = (badge.habit_id, tier_id)
            prev = existing_map.get(key)
            if prev is None:
                conn.execute(
                    """
                    INSERT INTO medal_history (
                        habit_id, habit_name, habit_emoji, habit_type,
                        theme, tier_id, material, threshold, first_unlocked_at, times_earned
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(habit_id, tier_id) DO NOTHING
                    """,
                    (
                        badge.habit_id,
                        badge.name,
                        badge.emoji,
                        badge.habit_type,
                        badge.theme,
                        tier_id,
                        material,
                        threshold,
                        ref_date_iso,
                        max(1, computed_cycles),
                    ),
                )
                changed = True
            else:
                new_times_earned = max(int(prev["times_earned"] or 1), computed_cycles)
                needs_update = (
                    prev["habit_name"] != badge.name
                    or prev["habit_emoji"] != badge.emoji
                    or prev["habit_type"] != badge.habit_type
                    or prev["theme"] != badge.theme
                    or prev["material"] != material
                    or int(prev["threshold"]) != threshold
                    or new_times_earned != int(prev["times_earned"] or 1)
                )
                if needs_update:
                    conn.execute(
                        """
                        UPDATE medal_history
                        SET habit_name = ?,
                            habit_emoji = ?,
                            habit_type = ?,
                            theme = ?,
                            material = ?,
                            threshold = ?,
                            times_earned = ?
                        WHERE habit_id = ? AND tier_id = ?
                        """,
                        (
                            badge.name,
                            badge.emoji,
                            badge.habit_type,
                            badge.theme,
                            material,
                            threshold,
                            new_times_earned,
                            badge.habit_id,
                            tier_id,
                        ),
                    )
                    changed = True

    if changed:
        conn.commit()


def _fetch_trophy_room(conn: sqlite3.Connection) -> list[MedalHistoryItem]:
    """Load persistent medal_history sorted Diamond -> Iron (plus comeback), newest first."""
    rows = conn.execute(
        """
        SELECT
            mh.id,
            mh.habit_id,
            mh.habit_name,
            mh.habit_emoji,
            mh.habit_type,
            mh.theme,
            mh.tier_id,
            mh.material,
            mh.threshold,
            mh.first_unlocked_at,
            mh.times_earned,
            h.id AS live_habit_id,
            h.archived_at AS live_archived_at
        FROM medal_history mh
        LEFT JOIN habits h ON h.id = mh.habit_id
        ORDER BY mh.first_unlocked_at DESC, mh.id DESC
        """
    ).fetchall()

    items = [
        MedalHistoryItem(
            id=int(row["id"]),
            habit_id=int(row["habit_id"]) if row["habit_id"] is not None else None,
            habit_name=str(row["habit_name"]),
            habit_emoji=str(row["habit_emoji"]) if row["habit_emoji"] is not None else None,
            habit_type=str(row["habit_type"]),
            theme=str(row["theme"]),
            tier_id=str(row["tier_id"]),
            tier_label=tier_label_for_id(str(row["tier_id"])),
            material=str(row["material"]),
            threshold=int(row["threshold"]),
            first_unlocked_at=str(row["first_unlocked_at"]),
            times_earned=int(row["times_earned"] or 1),
            is_archived_habit=(
                row["live_habit_id"] is None or row["live_archived_at"] is not None
            ),
        )
        for row in rows
    ]
    items.sort(key=lambda item: -tier_rank_for_id(item.tier_id))
    return items


@app.get("/api/badges", response_model=BadgesResponse)
def get_badges(
    response: Response,
    today: str | None = Query(default=None, description="Client local date (YYYY-MM-DD)"),
    conn: sqlite3.Connection = Depends(get_db),
) -> BadgesResponse:
    """Return computed automaticity badges, decay/comeback state, orbit integrity, and trophy room."""
    today_key, ref_date = _parse_today_param(today)
    all_habits, all_logs = _fetch_habits_with_logs(conn, category=None)
    habit_ids = [int(row["id"]) for row in all_habits]
    values_map, _ = _fetch_log_meta_by_habit(conn, habit_ids)
    slips_map = _fetch_slip_meta_by_habit(conn, habit_ids)
    rest_map = _fetch_rest_dates_by_habit(conn, habit_ids)
    evaluated, visual_state_eval, summary_eval = _evaluate_badges_from_rows(
        all_habits, all_logs, values_map, slips_map, rest_map, ref_date
    )
    habits_by_id = {int(row["id"]): row for row in all_habits}
    _sync_medal_history(
        conn,
        evaluated,
        today_key,
        all_logs=all_logs,
        slips_map=slips_map,
        rest_map=rest_map,
        habits_by_id=habits_by_id,
    )
    trophy_room = _fetch_trophy_room(conn)

    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"

    return BadgesResponse(
        date=today_key,
        visual_state=VisualState(**asdict(visual_state_eval)),
        summary=BadgesSummaryResponse(**asdict(summary_eval)),
        badges=[BadgeItem(**asdict(b)) for b in evaluated],
        trophy_room=trophy_room,
    )


def _compute_reminder_badge(
    row: sqlite3.Row,
    habit_type: str,
    dates: set[str],
    today_key: str,
    current_week_keys: set[str],
    values_map: dict[int, dict[str, float]],
    checked_map: dict[int, dict[str, list[int]]],
) -> str | None:
    """Compute a compact display badge for an actionable reminder habit."""
    hid = int(row["id"])
    if habit_type == "scheduled":
        target_per_week = int(row["target_per_week"])
        week_completed = sum(1 for d in dates if d in current_week_keys)
        return f"{week_completed}/{target_per_week} wk"
    if habit_type == "book":
        bp = compute_book_progress(
            dates,
            today_key,
            row["total_pages"],
            row["pages_per_day"],
            int(row["starting_page"] or 1),
        )
        return bp.book_range_label
    if habit_type == "milestone":
        cfg = _parse_config_json(row["config_json"])
        raw_label = cfg.get("unit_label")
        unit_label = str(raw_label).strip() if raw_label else "Lesson"
        raw_total = cfg.get("total_units")
        raw_goal = cfg.get("daily_goal_units")
        raw_start = cfg.get("start_unit")
        mp = compute_progress_range(
            dates,
            today_key,
            int(raw_total) if raw_total is not None else None,
            int(raw_goal) if raw_goal is not None else None,
            int(raw_start) if raw_start is not None else 1,
            finished_label="Completed",
            range_prefix=unit_label,
        )
        return format_milestone_badge(
            unit_label, mp.book_start_page, mp.book_end_page, mp.is_finished
        )
    if habit_type == "counter":
        cfg = _parse_config_json(row["config_json"])
        daily_target = float(cfg.get("daily_target") or 1.0)
        today_value = float(values_map.get(hid, {}).get(today_key, 0.0))
        return format_counter_badge(today_value, daily_target)
    if habit_type == "checklist":
        cfg = _parse_config_json(row["config_json"])
        raw_items = cfg.get("items")
        item_count = len(raw_items) if isinstance(raw_items, list) else 0
        checked_today = [
            i
            for i in checked_map.get(hid, {}).get(today_key, [])
            if 0 <= i < item_count
        ]
        return format_checklist_badge(len(checked_today), item_count)
    if habit_type == "rating":
        raw_val = values_map.get(hid, {}).get(today_key)
        today_rating = (
            int(round(raw_val))
            if raw_val is not None and 1 <= int(round(raw_val)) <= 5
            else None
        )
        return format_rating_badge(today_rating)
    return None


@app.get("/api/reminders", response_model=RemindersResponse)
def get_reminders(
    response: Response,
    today: str | None = Query(default=None, description="Client local date (YYYY-MM-DD)"),
    conn: sqlite3.Connection = Depends(get_db),
) -> RemindersResponse:
    """Return remaining actionable habits for iOS Shortcuts daily reminders."""
    today_key, ref_date = _parse_today_param(today)
    all_habits, all_logs = _fetch_habits_with_logs(conn, category=None)
    habit_ids = [int(row["id"]) for row in all_habits]
    values_map, checked_map = _fetch_log_meta_by_habit(conn, habit_ids)
    rest_map = _fetch_rest_dates_by_habit(conn, habit_ids)
    current_week_keys = {d.isoformat() for d in get_week_dates(ref_date, 0)}

    ranked: list[tuple[int, int, ReminderHabitItem]] = []
    for row in all_habits:
        raw_type = row["habit_type"]
        if raw_type == "clean_streak":
            continue
        habit_type = (
            raw_type
            if raw_type in (
                "positive",
                "book",
                "scheduled",
                "milestone",
                "counter",
                "checklist",
                "rating",
            )
            else "positive"
        )
        hid = int(row["id"])
        rest_set = rest_map.get(hid, set())
        if today_key in rest_set:
            continue
        dates = all_logs.get(hid, set())
        if today_key in dates:
            continue

        if habit_type == "scheduled":
            streaks = calculate_scheduled_streaks(
                dates,
                reference_date=ref_date,
                weekly_target=int(row["target_per_week"]),
                rest_dates=rest_set,
            )
        else:
            streaks = calculate_streaks(dates, reference_date=ref_date, rest_dates=rest_set)

        display_badge = _compute_reminder_badge(
            row, habit_type, dates, today_key, current_week_keys, values_map, checked_map
        )
        ranked.append(
            (
                -streaks.current,
                hid,
                ReminderHabitItem(
                    id=hid,
                    name=row["name"],
                    emoji=row["emoji"],
                    habit_type=habit_type,
                    display_badge=display_badge,
                ),
            )
        )

    ranked.sort(key=lambda entry: (entry[0], entry[1]))
    due_habits = [entry[2] for entry in ranked]
    remaining_count = len(due_habits)

    if remaining_count == 0:
        message = "All caught up for today!"
    elif remaining_count == 1:
        only = due_habits[0]
        message = f"1 habit left: {only.emoji} {only.name}"
    else:
        preview = ", ".join(h.name for h in due_habits[:3])
        suffix = "..." if remaining_count > 3 else ""
        message = f"{remaining_count} habits left: {preview}{suffix}"

    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"

    return RemindersResponse(
        date=today_key,
        remaining_count=remaining_count,
        due_habits=due_habits,
        message=message,
    )


@app.get("/api/gcal/status", response_model=GCalStatusResponse)
def get_gcal_status(
    response: Response,
    conn: sqlite3.Connection = Depends(get_db),
) -> GCalStatusResponse:
    """Return Google Calendar integration status without caching."""
    rows = conn.execute(
        "SELECT config_json FROM habits WHERE archived_at IS NULL"
    ).fetchall()
    synced_count = sum(
        1
        for row in rows
        if _extract_calendar_config(_parse_config_json(row["config_json"]))["gcal_event_id"]
    )
    status_data = gcal_sync.get_status(synced_count=synced_count)
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    return GCalStatusResponse(**status_data)  # type: ignore[arg-type]


@app.post("/api/gcal/sync", response_model=GCalSyncResponse)
def trigger_gcal_sync(
    today: str | None = Query(default=None, description="Client local date (YYYY-MM-DD)"),
    conn: sqlite3.Connection = Depends(get_db),
) -> GCalSyncResponse:
    """Trigger manual one-way reconciliation across active habits."""
    _, ref_date = _parse_today_param(today)
    all_habits, _ = _fetch_habits_with_logs(conn, category=None, include_archived=True)
    habit_rows = [_build_gcal_habit_row(row) for row in all_habits]
    result = gcal_sync.reconcile_all_habits(habit_rows, reference_date=ref_date)
    updated_event_ids = result.get("updated_event_ids", {})
    if isinstance(updated_event_ids, dict):
        for hid, new_event_id in updated_event_ids.items():
            _set_habit_gcal_event_id(conn, int(hid), new_event_id)
    return GCalSyncResponse(
        created=int(result["created"]),
        updated=int(result["updated"]),
        deleted=int(result["deleted"]),
        errors=int(result["errors"]),
        last_error=result["last_error"],
    )


@app.post("/api/seed")
def reset_demo_seed(
    today: str | None = Query(default=None),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict[str, int]:
    """Reset and re-seed the database with 60-day sample habits."""
    _, ref_date = _parse_today_param(today)
    count = seed_database(conn, force=True, reference_date=ref_date)
    return {"seeded": count}


STATIC_ASSET_EXTENSIONS = (".js", ".css", ".svg", ".png", ".webmanifest", ".ico")

if FRONTEND_DIR.is_dir():
    @app.middleware("http")
    async def set_static_cache_headers(request, call_next):
        """Apply ETag-friendly caching to HTML and static assets while leaving /api/* untouched."""
        response = await call_next(request)
        path = request.url.path
        if not path.startswith("/api/"):
            if path == "/" or path.endswith(".html"):
                response.headers["Cache-Control"] = "no-cache, must-revalidate"
            elif path.endswith(STATIC_ASSET_EXTENSIONS):
                response.headers["Cache-Control"] = "public, max-age=300, must-revalidate"
        return response

    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
