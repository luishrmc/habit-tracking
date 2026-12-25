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

from backend.database import get_db, init_db
from backend.models import (
    CategoryCreate,
    CategoryResponse,
    CompleteAllTodayRequest,
    CompleteAllTodayResponse,
    DailyRate,
    HabitCreate,
    HabitResponse,
    HabitStreakItem,
    HabitUpdate,
    LogToggleRequest,
    LogToggleResponse,
    StatsResponse,
    WidgetHabitItem,
    WidgetSummaryResponse,
    calculate_scheduled_streaks,
    calculate_streaks,
    compute_book_progress,
    compute_progress_range,
    format_milestone_badge,
    get_month_dates,
    get_week_dates,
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


def _fetch_habits_with_logs(
    conn: sqlite3.Connection,
    *,
    category: str | None = None,
    include_archived: bool = False,
    archived_only: bool = False,
) -> tuple[list[sqlite3.Row], dict[int, set[str]]]:
    """Load supported habits (positive, book, scheduled, milestone) and map each habit_id to completed YYYY-MM-DD strings."""
    conditions: list[str] = ["habit_type IN ('positive', 'book', 'scheduled', 'milestone')"]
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
        f"SELECT * FROM habits {where_clause} ORDER BY id DESC",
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
) -> HabitResponse:
    """Construct a HabitResponse with computed streaks, completions, and type-specific progress."""
    period_keys = {d.isoformat() for d in period_day_objs}
    period_completed = sorted(d for d in all_dates if d in period_keys)
    today_key = ref_date.isoformat()
    raw_type = row["habit_type"]
    habit_type = (
        raw_type
        if raw_type in ("positive", "book", "scheduled", "milestone")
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
    is_finished = False
    display_badge: str | None = None

    if habit_type == "scheduled":
        streak_unit = "weeks"
        streaks = calculate_scheduled_streaks(
            all_dates,
            reference_date=ref_date,
            weekly_target=target_per_week,
        )
        current_week_keys = {d.isoformat() for d in get_week_dates(ref_date, 0)}
        week_completed = sum(1 for d in all_dates if d in current_week_keys)
        week_target = target_per_week
        display_badge = f"{week_completed}/{week_target} wk"
    else:
        streaks = calculate_streaks(all_dates, reference_date=ref_date)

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
        display_badge=display_badge,
        created_at=row["created_at"],
        archived_at=row["archived_at"],
        current_streak=streaks.current,
        best_streak=streaks.best,
        completed_dates=period_completed,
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
    """Fetch one habit by id with its streak metrics, completions, and book progress."""
    _, ref_date = _parse_today_param(today)
    period_day_objs = _resolve_period_dates(ref_date, period, week_offset, month_offset)
    row = conn.execute("SELECT * FROM habits WHERE id = ?", (habit_id,)).fetchone()
    logs = conn.execute(
        "SELECT completed_date FROM completions WHERE habit_id = ?",
        (habit_id,),
    ).fetchall()
    all_dates = {log["completed_date"] for log in logs}
    return _build_habit_response(row, all_dates, period_day_objs, ref_date)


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

    return [
        _build_habit_response(
            row,
            log_map.get(row["id"], set()),
            period_day_objs,
            ref_date,
        )
        for row in habits
    ]


@app.post("/api/habits", response_model=HabitResponse, status_code=status.HTTP_201_CREATED)
def create_habit(
    payload: HabitCreate,
    today: str | None = Query(default=None),
    conn: sqlite3.Connection = Depends(get_db),
) -> HabitResponse:
    """Create a new positive, book, scheduled, or milestone habit."""
    _parse_today_param(today)
    now_iso = datetime.now().isoformat(timespec="seconds")
    config_json = (
        json.dumps(
            {
                "unit_label": payload.unit_label or "Lesson",
                "total_units": payload.total_units,
                "daily_goal_units": payload.daily_goal_units,
                "start_unit": payload.start_unit if payload.start_unit is not None else 1,
            }
        )
        if payload.habit_type == "milestone"
        else None
    )
    cursor = conn.execute(
        """
        INSERT INTO habits (
            name, category, emoji, color, target_per_week,
            habit_type, total_pages, pages_per_day, starting_page, config_json, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            now_iso,
        ),
    )
    habit_id = int(cursor.lastrowid)
    conn.commit()
    return _fetch_single_habit_response(conn, habit_id, today=today)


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
    milestone_keys = ("unit_label", "total_units", "daily_goal_units", "start_unit")
    milestone_updates = {k: updates.pop(k) for k in milestone_keys if k in updates}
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

    if updates:
        assignments = ", ".join(f"{col} = ?" for col in updates)
        conn.execute(
            f"UPDATE habits SET {assignments} WHERE id = ?",
            [*updates.values(), habit_id],
        )
        conn.commit()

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
        "SELECT id, archived_at FROM habits WHERE id = ?",
        (habit_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")

    if permanent:
        conn.execute("DELETE FROM habits WHERE id = ?", (habit_id,))
        conn.commit()
        return {"deleted": True, "id": habit_id}

    if row["archived_at"] is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")

    now_iso = datetime.now().isoformat(timespec="seconds")
    conn.execute("UPDATE habits SET archived_at = ? WHERE id = ?", (now_iso, habit_id))
    conn.commit()
    return {"archived": True, "id": habit_id}


@app.get("/api/export")
def export_backup(conn: sqlite3.Connection = Depends(get_db)) -> JSONResponse:
    """Export all supported habits and completion logs as a downloadable JSON backup."""
    habits = [
        dict(row)
        for row in conn.execute(
            "SELECT * FROM habits WHERE habit_type IN ('positive', 'book', 'scheduled', 'milestone') ORDER BY id ASC"
        ).fetchall()
    ]
    completions = [
        dict(row)
        for row in conn.execute(
            "SELECT id, habit_id, completed_date, created_at FROM completions ORDER BY completed_date ASC, habit_id ASC"
        ).fetchall()
    ]
    now = datetime.now()
    payload = {
        "exported_at": now.isoformat(timespec="seconds"),
        "habits": habits,
        "completions": completions,
    }
    filename = f"orbit-habits-backup-{now.date().isoformat()}.json"
    return JSONResponse(
        content=payload,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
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
        "SELECT id, habit_type FROM habits WHERE id = ? AND archived_at IS NULL AND habit_type IN ('positive', 'book', 'scheduled', 'milestone')",
        (payload.habit_id,),
    ).fetchone()
    if habit is None:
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


@app.post("/api/logs/complete-all", response_model=CompleteAllTodayResponse)
def complete_all_today(
    payload: CompleteAllTodayRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> CompleteAllTodayResponse:
    """Mark all active positive and book habits complete for today."""
    ref_date = resolve_reference_date(payload.today)
    today_key = ref_date.isoformat()

    habits, log_map = _fetch_habits_with_logs(conn, category=payload.category)
    now_iso = datetime.now().isoformat(timespec="seconds")

    added = 0
    for row in habits:
        if today_key not in log_map.get(row["id"], set()):
            conn.execute(
                "INSERT OR IGNORE INTO completions (habit_id, completed_date, created_at) VALUES (?, ?, ?)",
                (row["id"], today_key, now_iso),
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

    if category and category != "All":
        chart_habits = [h for h in all_habits if h["category"] == category]
    else:
        chart_habits = all_habits

    today_total = len(all_habits)
    today_completed = sum(1 for h in all_habits if today_key in all_logs.get(h["id"], set()))
    today_pct = round((today_completed / today_total) * 100) if today_total > 0 else 0

    weekly_checks = 0
    weekly_target_total = 0
    top_active_streak = 0
    top_active_habit = "Start logging today"
    top_best_streak = 0
    top_best_habit = "Personal best streak"

    for row in all_habits:
        dates = all_logs.get(row["id"], set())
        target = (
            prorate_monthly_target(row["target_per_week"], days_in_period)
            if period == "month"
            else row["target_per_week"]
        )
        weekly_target_total += target
        weekly_checks += sum(1 for k in period_keys if k in dates)

        streaks = calculate_streaks(dates, reference_date=ref_date)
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

    chart_total = len(chart_habits)
    daily_rates: list[DailyRate] = []
    perfect_days = 0
    sum_pct = 0
    counted_days = 0

    for idx, day_obj in enumerate(period_days):
        day_key = day_obj.isoformat()
        is_future = day_key > today_key
        is_today = day_key == today_key
        completed_count = sum(1 for h in chart_habits if day_key in all_logs.get(h["id"], set()))
        rate = round((completed_count / chart_total) * 100) if chart_total > 0 else 0

        if rate == 100 and chart_total > 0 and not is_future:
            perfect_days += 1
        if not is_future:
            sum_pct += rate
            counted_days += 1

        daily_rates.append(
            DailyRate(
                date=day_key,
                day_label=str(day_obj.day) if period == "month" else SHORT_DAY_NAMES[idx],
                completed_count=completed_count,
                total_habits=chart_total,
                rate=rate,
                is_future=is_future,
                is_today=is_today,
            )
        )

    daily_avg_pct = round(sum_pct / counted_days) if counted_days > 0 else 0

    habit_streaks: list[HabitStreakItem] = []
    for row in chart_habits:
        streaks = calculate_streaks(all_logs.get(row["id"], set()), reference_date=ref_date)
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

    items: list[WidgetHabitItem] = []
    today_completed = 0
    top_streak = 0
    top_streak_habit = ""

    current_week_keys = {d.isoformat() for d in get_week_dates(ref_date, 0)}

    for row in all_habits:
        hid = row["id"]
        dates = all_logs.get(hid, set())
        completed_today = today_key in dates
        if completed_today:
            today_completed += 1

        raw_type = row["habit_type"]
        habit_type = (
            raw_type
            if raw_type in ("positive", "book", "scheduled", "milestone")
            else "positive"
        )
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
            )
            week_completed = sum(1 for d in dates if d in current_week_keys)
            display_badge = f"{week_completed}/{target_per_week} wk"
        else:
            streaks = calculate_streaks(dates, reference_date=ref_date)

        if streaks.current > top_streak:
            top_streak = streaks.current
            top_streak_habit = f"{row['emoji']} {row['name']}"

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

    today_total = len(all_habits)
    today_pct = round((today_completed / today_total) * 100) if today_total > 0 else 0
    remaining_count = today_total - today_completed

    items.sort(key=lambda item: (item.completed_today, -item.current_streak, item.id))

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
        top_streak_habit=top_streak_habit,
        habits=items[:limit],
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
