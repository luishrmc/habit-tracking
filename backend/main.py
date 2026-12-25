"""FastAPI application, REST API routes, and static frontend mounting."""

from __future__ import annotations

import json
import math
import os
import sqlite3
import time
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
    FocusHabitSummary,
    FocusSyncRequest,
    FocusSyncResponse,
    HabitCreate,
    HabitResponse,
    HabitStreakItem,
    HabitUpdate,
    LogToggleRequest,
    LogToggleResponse,
    PomodoroActionRequest,
    PomodoroStateResponse,
    StatsResponse,
    StreakInfo,
    TimeEvolutionPoint,
    TimeEvolutionResponse,
    TrackedDomainHabit,
    UsageSyncHabitStatus,
    UsageSyncRequest,
    UsageSyncResponse,
    WidgetHabitItem,
    WidgetSummaryResponse,
    calculate_focus_streaks,
    calculate_limit_streaks,
    calculate_streaks,
    domain_matches,
    evaluate_focus_completed_dates,
    evaluate_limit_completed_dates,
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


def _fetch_habits_with_logs(
    conn: sqlite3.Connection,
    *,
    category: str | None = None,
    include_archived: bool = False,
    archived_only: bool = False,
) -> tuple[list[sqlite3.Row], dict[int, set[str]]]:
    """Load habits and map each habit_id to its set of completed YYYY-MM-DD strings."""
    conditions: list[str] = []
    params: list[object] = []

    if archived_only:
        conditions.append("archived_at IS NOT NULL")
    elif not include_archived:
        conditions.append("archived_at IS NULL")
    if category and category != "All":
        conditions.append("category = ?")
        params.append(category)

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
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


def _parse_tracked_domains(raw: str | None) -> list[str]:
    """Decode JSON-encoded tracked_domains column into a list of hostnames."""
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return [str(item) for item in parsed] if isinstance(parsed, list) else []
    except (ValueError, TypeError):
        return []


def _fetch_usage_by_habit(
    conn: sqlite3.Connection,
    habit_ids: list[int],
) -> dict[int, dict[str, int]]:
    """Aggregate domain_usage seconds_spent per habit_id and local YYYY-MM-DD date."""
    if not habit_ids:
        return {}
    placeholders = ",".join("?" for _ in habit_ids)
    rows = conn.execute(
        f"""
        SELECT habit_id, usage_date, SUM(seconds_spent) AS total_seconds
        FROM domain_usage
        WHERE habit_id IN ({placeholders})
        GROUP BY habit_id, usage_date
        """,
        habit_ids,
    ).fetchall()
    usage_map: dict[int, dict[str, int]] = {hid: {} for hid in habit_ids}
    for row in rows:
        usage_map[row["habit_id"]][row["usage_date"]] = int(row["total_seconds"] or 0)
    return usage_map


def _fetch_focus_by_habit(
    conn: sqlite3.Connection,
    habit_ids: list[int],
) -> dict[int, dict[str, int]]:
    """Load focus_logs seconds_spent per habit_id and local YYYY-MM-DD date."""
    if not habit_ids:
        return {}
    placeholders = ",".join("?" for _ in habit_ids)
    rows = conn.execute(
        f"""
        SELECT habit_id, focus_date, seconds_spent
        FROM focus_logs
        WHERE habit_id IN ({placeholders})
        """,
        habit_ids,
    ).fetchall()
    focus_map: dict[int, dict[str, int]] = {hid: {} for hid in habit_ids}
    for row in rows:
        focus_map[row["habit_id"]][row["focus_date"]] = int(row["seconds_spent"] or 0)
    return focus_map


def _compute_habit_streaks(
    row: sqlite3.Row,
    all_dates: set[str],
    usage_by_date: dict[str, int],
    ref_date: date,
    focus_by_date: dict[str, int] | None = None,
) -> StreakInfo:
    """Dispatch streak calculation for positive, limit, or focus_timer habits."""
    if row["habit_type"] == "limit" and row["max_minutes_per_day"]:
        return calculate_limit_streaks(
            usage_by_date,
            row["max_minutes_per_day"],
            row["created_at"],
            reference_date=ref_date,
        )
    if row["habit_type"] == "focus_timer" and row["target_minutes_per_day"]:
        return calculate_focus_streaks(
            focus_by_date or {},
            row["target_minutes_per_day"],
            reference_date=ref_date,
        )
    return calculate_streaks(all_dates, reference_date=ref_date)


def _build_habit_response(
    row: sqlite3.Row,
    all_dates: set[str],
    period_day_objs: list[date],
    ref_date: date,
    usage_by_date: dict[str, int] | None = None,
    focus_by_date: dict[str, int] | None = None,
) -> HabitResponse:
    """Construct a HabitResponse with computed streaks, completions, usage, and focus."""
    usage = usage_by_date or {}
    focus = focus_by_date or {}
    period_keys = {d.isoformat() for d in period_day_objs}
    streaks = _compute_habit_streaks(row, all_dates, usage, ref_date, focus)

    if row["habit_type"] == "limit" and row["max_minutes_per_day"]:
        period_completed = evaluate_limit_completed_dates(
            usage,
            row["max_minutes_per_day"],
            row["created_at"],
            period_day_objs,
            ref_date,
        )
    elif row["habit_type"] == "focus_timer" and row["target_minutes_per_day"]:
        qualifying = evaluate_focus_completed_dates(focus, row["target_minutes_per_day"])
        period_completed = sorted(d for d in qualifying if d in period_keys)
    else:
        period_completed = sorted(d for d in all_dates if d in period_keys)

    today_key = ref_date.isoformat()
    daily_usage = {k: usage[k] for k in period_keys if k in usage}
    daily_focus = {k: focus[k] for k in period_keys if k in focus}
    return HabitResponse(
        id=row["id"],
        name=row["name"],
        category=row["category"],
        emoji=row["emoji"],
        color=row["color"],
        target_per_week=row["target_per_week"],
        habit_type=row["habit_type"] or "positive",
        max_minutes_per_day=row["max_minutes_per_day"],
        limit_unit=row["limit_unit"] or "minutes",
        tracked_domains=_parse_tracked_domains(row["tracked_domains"]),
        target_minutes_per_day=row["target_minutes_per_day"],
        pomodoro_focus_minutes=row["pomodoro_focus_minutes"] or 25,
        pomodoro_break_minutes=row["pomodoro_break_minutes"] or 5,
        created_at=row["created_at"],
        archived_at=row["archived_at"],
        current_streak=streaks.current,
        best_streak=streaks.best,
        completed_dates=period_completed,
        today_usage_seconds=usage.get(today_key, 0),
        daily_usage_seconds=daily_usage,
        today_focus_seconds=focus.get(today_key, 0),
        daily_focus_seconds=daily_focus,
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


def _fetch_single_habit_response(
    conn: sqlite3.Connection,
    habit_id: int,
    *,
    today: str | None = None,
    week_offset: int = 0,
    period: Literal["week", "month"] = "week",
    month_offset: int = 0,
) -> HabitResponse:
    """Fetch one habit by id with its streak metrics and period completions."""
    _, ref_date = _parse_today_param(today)
    period_day_objs = _resolve_period_dates(ref_date, period, week_offset, month_offset)  # type: ignore[arg-type]
    row = conn.execute("SELECT * FROM habits WHERE id = ?", (habit_id,)).fetchone()
    logs = conn.execute(
        "SELECT completed_date FROM completions WHERE habit_id = ?",
        (habit_id,),
    ).fetchall()
    all_dates = {log["completed_date"] for log in logs}
    usage_map = _fetch_usage_by_habit(conn, [habit_id])
    focus_map = _fetch_focus_by_habit(conn, [habit_id])
    return _build_habit_response(
        row,
        all_dates,
        period_day_objs,
        ref_date,  # type: ignore[arg-type]
        usage_map.get(habit_id),
        focus_map.get(habit_id),
    )


def _parse_today_param(today: str | None) -> tuple[str, object]:
    """Parse optional YYYY-MM-DD query param or raise HTTP 400."""
    try:
        ref = resolve_reference_date(today)
        return ref.isoformat(), ref
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


def _resolve_habit_threshold_minutes(
    habit_type: str | None,
    max_minutes: int | None,
    target_minutes: int | None,
) -> int | None:
    """Return the active daily threshold in minutes for limit or focus_timer habits."""
    raw = target_minutes if habit_type == "focus_timer" else max_minutes if habit_type == "limit" else None
    return int(raw) if raw is not None and int(raw) > 0 else None


def _upsert_target_history(
    conn: sqlite3.Connection,
    habit_id: int,
    target_minutes: int,
    effective_date: str,
    now_iso: str | None = None,
) -> None:
    """Insert or update a dated threshold snapshot in habit_target_history."""
    timestamp = now_iso or datetime.now().isoformat(timespec="seconds")
    conn.execute(
        """
        INSERT INTO habit_target_history (habit_id, target_minutes, effective_date, created_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(habit_id, effective_date)
        DO UPDATE SET target_minutes = excluded.target_minutes
        """,
        (habit_id, target_minutes, effective_date, timestamp),
    )


def _resolve_effective_target_minutes(
    history_rows: list[sqlite3.Row],
    day_key: str,
    fallback_minutes: int,
) -> int:
    """Resolve the active threshold for day_key (latest effective_date <= day_key, else earliest)."""
    if not history_rows:
        return fallback_minutes
    matched: int | None = None
    for row in history_rows:
        if row["effective_date"] <= day_key:
            matched = int(row["target_minutes"])
        else:
            break
    if matched is not None:
        return matched
    return int(history_rows[0]["target_minutes"])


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
    """List habits with computed streaks and completion dates for the selected week or month."""
    _, ref_date = _parse_today_param(today)
    period_day_objs = _resolve_period_dates(ref_date, period, week_offset, month_offset)  # type: ignore[arg-type]
    habits, log_map = _fetch_habits_with_logs(
        conn,
        category=category,
        include_archived=include_archived,
        archived_only=archived_only,
    )
    usage_map = _fetch_usage_by_habit(conn, [row["id"] for row in habits])
    focus_map = _fetch_focus_by_habit(conn, [row["id"] for row in habits])

    return [
        _build_habit_response(
            row,
            log_map.get(row["id"], set()),
            period_day_objs,
            ref_date,  # type: ignore[arg-type]
            usage_map.get(row["id"]),
            focus_map.get(row["id"]),
        )
        for row in habits
    ]


@app.post("/api/habits", response_model=HabitResponse, status_code=status.HTTP_201_CREATED)
def create_habit(
    payload: HabitCreate,
    today: str | None = Query(default=None),
    conn: sqlite3.Connection = Depends(get_db),
) -> HabitResponse:
    """Create a new positive or time-limit daily habit."""
    today_key, _ = _parse_today_param(today)
    now_iso = datetime.now().isoformat(timespec="seconds")
    domains_json = json.dumps(payload.tracked_domains) if payload.habit_type == "limit" else None
    cursor = conn.execute(
        """
        INSERT INTO habits (
            name, category, emoji, color, target_per_week,
            habit_type, max_minutes_per_day, limit_unit, tracked_domains,
            target_minutes_per_day, pomodoro_focus_minutes, pomodoro_break_minutes, created_at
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
            payload.max_minutes_per_day,
            payload.limit_unit,
            domains_json,
            payload.target_minutes_per_day,
            payload.pomodoro_focus_minutes,
            payload.pomodoro_break_minutes,
            now_iso,
        ),
    )
    habit_id = int(cursor.lastrowid)
    initial_threshold = _resolve_habit_threshold_minutes(
        payload.habit_type,
        payload.max_minutes_per_day,
        payload.target_minutes_per_day,
    )
    if initial_threshold is not None:
        _upsert_target_history(conn, habit_id, initial_threshold, today_key, now_iso)
    conn.commit()
    row = conn.execute("SELECT * FROM habits WHERE id = ?", (habit_id,)).fetchone()
    return HabitResponse(
        id=row["id"],
        name=row["name"],
        category=row["category"],
        emoji=row["emoji"],
        color=row["color"],
        target_per_week=row["target_per_week"],
        habit_type=row["habit_type"] or "positive",
        max_minutes_per_day=row["max_minutes_per_day"],
        limit_unit=row["limit_unit"] or "minutes",
        tracked_domains=_parse_tracked_domains(row["tracked_domains"]),
        target_minutes_per_day=row["target_minutes_per_day"],
        pomodoro_focus_minutes=row["pomodoro_focus_minutes"] or 25,
        pomodoro_break_minutes=row["pomodoro_break_minutes"] or 5,
        created_at=row["created_at"],
        archived_at=row["archived_at"],
        current_streak=0,
        best_streak=0,
        completed_dates=[],
    )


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
        "SELECT id, archived_at, habit_type FROM habits WHERE id = ?",
        (habit_id,),
    ).fetchone()
    if row is None or row["archived_at"] is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "tracked_domains" in updates:
        updates["tracked_domains"] = (
            json.dumps(updates["tracked_domains"]) if updates["tracked_domains"] is not None else None
        )
    if updates.get("habit_type") == "positive":
        updates["max_minutes_per_day"] = None
        updates["target_minutes_per_day"] = None
        updates["limit_unit"] = "minutes"
        updates["tracked_domains"] = None
    elif updates.get("habit_type") == "focus_timer":
        updates["max_minutes_per_day"] = None
        updates["tracked_domains"] = None
    elif updates.get("habit_type") == "limit":
        updates["target_minutes_per_day"] = None
    if updates:
        today_key, _ = _parse_today_param(today)
        assignments = ", ".join(f"{col} = ?" for col in updates)
        conn.execute(
            f"UPDATE habits SET {assignments} WHERE id = ?",
            [*updates.values(), habit_id],
        )
        if any(k in updates for k in ("habit_type", "max_minutes_per_day", "target_minutes_per_day")):
            updated_row = conn.execute(
                "SELECT habit_type, max_minutes_per_day, target_minutes_per_day FROM habits WHERE id = ?",
                (habit_id,),
            ).fetchone()
            if updated_row is not None:
                threshold = _resolve_habit_threshold_minutes(
                    updated_row["habit_type"],
                    updated_row["max_minutes_per_day"],
                    updated_row["target_minutes_per_day"],
                )
                if threshold is not None:
                    _upsert_target_history(conn, habit_id, threshold, today_key)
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
    """Export all habits and completion logs as a downloadable JSON backup."""
    habits = [
        dict(row)
        for row in conn.execute("SELECT * FROM habits ORDER BY id ASC").fetchall()
    ]
    completions = [
        dict(row)
        for row in conn.execute(
            "SELECT id, habit_id, completed_date, created_at FROM completions ORDER BY completed_date ASC, habit_id ASC"
        ).fetchall()
    ]
    domain_usage = [
        dict(row)
        for row in conn.execute(
            "SELECT id, habit_id, usage_date, domain, seconds_spent, updated_at FROM domain_usage ORDER BY usage_date ASC, habit_id ASC"
        ).fetchall()
    ]
    focus_logs = [
        dict(row)
        for row in conn.execute(
            "SELECT id, habit_id, focus_date, seconds_spent, updated_at FROM focus_logs ORDER BY focus_date ASC, habit_id ASC"
        ).fetchall()
    ]
    now = datetime.now()
    payload = {
        "exported_at": now.isoformat(timespec="seconds"),
        "habits": habits,
        "completions": completions,
        "domain_usage": domain_usage,
        "focus_logs": focus_logs,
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
    """Idempotently toggle a habit completion for a local YYYY-MM-DD date."""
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
    if habit["habit_type"] in ("limit", "focus_timer"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Time-limit and focus-timer habits are tracked automatically.",
        )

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
    """Mark all active habits (optionally filtered by category) complete for today."""
    ref_date = resolve_reference_date(payload.today)
    today_key = ref_date.isoformat()

    habits, log_map = _fetch_habits_with_logs(conn, category=payload.category)
    now_iso = datetime.now().isoformat(timespec="seconds")

    added = 0
    for row in habits:
        if row["habit_type"] in ("limit", "focus_timer"):
            continue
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
    period_days = _resolve_period_dates(ref_date, period, week_offset, month_offset)  # type: ignore[arg-type]
    period_keys = [d.isoformat() for d in period_days]
    days_in_period = len(period_days)

    # Global KPIs across all active habits, plus filtered chart datasets.
    all_habits, all_logs = _fetch_habits_with_logs(conn, category=None)
    habit_ids = [h["id"] for h in all_habits]
    usage_map = _fetch_usage_by_habit(conn, habit_ids)
    focus_map = _fetch_focus_by_habit(conn, habit_ids)

    # Precompute effective completion dates per habit for the requested period.
    completed_by_habit: dict[int, set[str]] = {}
    for row in all_habits:
        hid = row["id"]
        if row["habit_type"] == "limit" and row["max_minutes_per_day"]:
            completed_by_habit[hid] = set(
                evaluate_limit_completed_dates(
                    usage_map.get(hid, {}),
                    row["max_minutes_per_day"],
                    row["created_at"],
                    period_days,
                    ref_date,  # type: ignore[arg-type]
                )
            )
        elif row["habit_type"] == "focus_timer" and row["target_minutes_per_day"]:
            completed_by_habit[hid] = evaluate_focus_completed_dates(
                focus_map.get(hid, {}),
                row["target_minutes_per_day"],
            )
        else:
            completed_by_habit[hid] = all_logs.get(hid, set())

    if category and category != "All":
        chart_habits = [h for h in all_habits if h["category"] == category]
    else:
        chart_habits = all_habits

    today_total = len(all_habits)
    today_completed = sum(1 for h in all_habits if today_key in completed_by_habit[h["id"]])
    today_pct = round((today_completed / today_total) * 100) if today_total > 0 else 0

    weekly_checks = 0
    weekly_target_total = 0
    top_active_streak = 0
    top_active_habit = "Start logging today"
    top_best_streak = 0
    top_best_habit = "Personal best streak"

    for row in all_habits:
        hid = row["id"]
        dates = all_logs.get(hid, set())
        target = (
            prorate_monthly_target(row["target_per_week"], days_in_period)
            if period == "month"
            else row["target_per_week"]
        )
        weekly_target_total += target
        weekly_checks += sum(1 for k in period_keys if k in completed_by_habit[hid])

        streaks = _compute_habit_streaks(
            row,
            dates,
            usage_map.get(hid, {}),
            ref_date,  # type: ignore[arg-type]
            focus_map.get(hid, {}),
        )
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

    # Period daily completion rates for the selected category/view.
    chart_total = len(chart_habits)
    daily_rates: list[DailyRate] = []
    perfect_days = 0
    sum_pct = 0
    counted_days = 0

    for idx, day_obj in enumerate(period_days):
        day_key = day_obj.isoformat()
        is_future = day_key > today_key
        is_today = day_key == today_key
        completed_count = sum(1 for h in chart_habits if day_key in completed_by_habit[h["id"]])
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
        hid = row["id"]
        streaks = _compute_habit_streaks(
            row,
            all_logs.get(hid, set()),
            usage_map.get(hid, {}),
            ref_date,  # type: ignore[arg-type]
            focus_map.get(hid, {}),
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


@app.get("/api/usage/tracked-domains", response_model=list[TrackedDomainHabit])
def get_tracked_domains(
    today: str | None = Query(default=None, description="Client local date (YYYY-MM-DD)"),
    conn: sqlite3.Connection = Depends(get_db),
) -> list[TrackedDomainHabit]:
    """Return active time-limit habits and their today usage for sync clients."""
    today_key, _ = _parse_today_param(today)
    rows = conn.execute(
        """
        SELECT id, name, emoji, max_minutes_per_day, limit_unit, tracked_domains
        FROM habits
        WHERE archived_at IS NULL AND habit_type = 'limit' AND max_minutes_per_day IS NOT NULL
        ORDER BY id ASC
        """
    ).fetchall()
    usage_map = _fetch_usage_by_habit(conn, [r["id"] for r in rows])
    return [
        TrackedDomainHabit(
            id=r["id"],
            name=r["name"],
            emoji=r["emoji"],
            max_minutes_per_day=r["max_minutes_per_day"],
            limit_unit=r["limit_unit"] or "minutes",
            tracked_domains=_parse_tracked_domains(r["tracked_domains"]),
            today_usage_seconds=usage_map.get(r["id"], {}).get(today_key, 0),
        )
        for r in rows
    ]


@app.get("/api/usage/history", response_model=TimeEvolutionResponse)
def get_usage_history(
    habit_id: int = Query(..., description="Time-limit or focus-timer habit ID"),
    today: str | None = Query(default=None, description="Client local date (YYYY-MM-DD)"),
    period: Literal["week", "month"] = Query(default="week"),
    week_offset: int = Query(default=0, le=0),
    month_offset: int = Query(default=0, le=0),
    conn: sqlite3.Connection = Depends(get_db),
) -> TimeEvolutionResponse:
    """Return daily time spent vs. threshold for a selected limit or focus_timer habit."""
    today_key, ref_date = _parse_today_param(today)
    row = conn.execute(
        """
        SELECT id, name, emoji, habit_type, max_minutes_per_day, target_minutes_per_day, limit_unit
        FROM habits
        WHERE id = ? AND archived_at IS NULL
        """,
        (habit_id,),
    ).fetchone()
    if row is None or row["habit_type"] not in ("limit", "focus_timer"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Time-tracking habit not found.")

    is_focus = row["habit_type"] == "focus_timer"
    raw_threshold = row["target_minutes_per_day"] if is_focus else row["max_minutes_per_day"]
    if not raw_threshold or int(raw_threshold) <= 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Time-tracking habit threshold not configured.")

    period_days = _resolve_period_dates(ref_date, period, week_offset, month_offset)  # type: ignore[arg-type]
    secs_by_date = (
        _fetch_focus_by_habit(conn, [habit_id]).get(habit_id, {})
        if is_focus
        else _fetch_usage_by_habit(conn, [habit_id]).get(habit_id, {})
    )
    threshold_mins = int(raw_threshold)
    history_rows = conn.execute(
        """
        SELECT effective_date, target_minutes
        FROM habit_target_history
        WHERE habit_id = ?
        ORDER BY effective_date ASC
        """,
        (habit_id,),
    ).fetchall()

    points: list[TimeEvolutionPoint] = []
    target_series: list[int] = []
    for idx, day_obj in enumerate(period_days):
        day_key = day_obj.isoformat()
        secs = secs_by_date.get(day_key, 0)
        eff_mins = _resolve_effective_target_minutes(history_rows, day_key, threshold_mins)
        eff_secs = eff_mins * 60
        target_series.append(eff_mins)
        points.append(
            TimeEvolutionPoint(
                date=day_key,
                day_label=str(day_obj.day) if period == "month" else SHORT_DAY_NAMES[idx],
                seconds_spent=secs,
                minutes_spent=round(secs / 60, 1),
                exceeded=False if is_focus else (secs > eff_secs),
                met_target=(secs >= eff_secs) if is_focus else False,
                is_future=day_key > today_key,
                target_minutes=eff_mins,
            )
        )

    return TimeEvolutionResponse(
        habit_id=row["id"],
        name=row["name"],
        emoji=row["emoji"],
        habit_type=row["habit_type"],
        limit_unit=row["limit_unit"] or "minutes",
        max_minutes_per_day=threshold_mins,
        target_minutes_per_day=threshold_mins if is_focus else None,
        period=period,
        points=points,
        target_minutes=target_series,
    )


@app.post("/api/usage/sync", response_model=UsageSyncResponse)
def sync_domain_usage(
    payload: UsageSyncRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> UsageSyncResponse:
    """Upsert accumulated browser usage deltas for matching active time-limit habits."""
    today_key, ref_date = _parse_today_param(payload.today)
    for entry in payload.entries:
        if parse_local_date(entry.date) > ref_date:  # type: ignore[operator]
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot sync browser usage for future dates.",
            )

    limit_rows = conn.execute(
        """
        SELECT id, name, max_minutes_per_day, tracked_domains
        FROM habits
        WHERE archived_at IS NULL AND habit_type = 'limit' AND max_minutes_per_day IS NOT NULL
        ORDER BY id ASC
        """
    ).fetchall()

    now_iso = datetime.now().isoformat(timespec="seconds")
    synced_entries = 0
    for entry in payload.entries:
        for row in limit_rows:
            patterns = _parse_tracked_domains(row["tracked_domains"])
            if any(domain_matches(entry.domain, pat) for pat in patterns):
                conn.execute(
                    """
                    INSERT INTO domain_usage (habit_id, usage_date, domain, seconds_spent, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(habit_id, usage_date, domain) DO UPDATE SET
                        seconds_spent = domain_usage.seconds_spent + excluded.seconds_spent,
                        updated_at = excluded.updated_at
                    """,
                    (row["id"], entry.date, entry.domain, entry.delta_seconds, now_iso),
                )
                synced_entries += 1
    conn.commit()

    usage_map = _fetch_usage_by_habit(conn, [r["id"] for r in limit_rows])
    statuses = []
    for row in limit_rows:
        today_secs = usage_map.get(row["id"], {}).get(today_key, 0)
        max_mins = row["max_minutes_per_day"]
        statuses.append(
            UsageSyncHabitStatus(
                habit_id=row["id"],
                name=row["name"],
                today_usage_seconds=today_secs,
                max_minutes_per_day=max_mins,
                exceeded=today_secs > max_mins * 60,
            )
        )
    return UsageSyncResponse(synced_entries=synced_entries, habits=statuses)


@app.post("/api/focus/sync", response_model=FocusSyncResponse)
def sync_focus_time(
    payload: FocusSyncRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> FocusSyncResponse:
    """Upsert elapsed Pomodoro focus seconds for a focus_timer habit."""
    _, ref_date = _parse_today_param(payload.today)
    if parse_local_date(payload.date) > ref_date:  # type: ignore[operator]
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot sync focus time for future dates.",
        )

    row = conn.execute(
        """
        SELECT id, habit_type, target_minutes_per_day
        FROM habits
        WHERE id = ? AND archived_at IS NULL
        """,
        (payload.habit_id,),
    ).fetchone()
    if row is None or row["habit_type"] != "focus_timer" or not row["target_minutes_per_day"]:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Focus-timer habit not found.")

    now_iso = datetime.now().isoformat(timespec="seconds")
    conn.execute(
        """
        INSERT INTO focus_logs (habit_id, focus_date, seconds_spent, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(habit_id, focus_date) DO UPDATE SET
            seconds_spent = focus_logs.seconds_spent + excluded.seconds_spent,
            updated_at = excluded.updated_at
        """,
        (payload.habit_id, payload.date, payload.delta_seconds, now_iso),
    )
    conn.commit()

    updated = conn.execute(
        "SELECT seconds_spent FROM focus_logs WHERE habit_id = ? AND focus_date = ?",
        (payload.habit_id, payload.date),
    ).fetchone()
    total_secs = int(updated["seconds_spent"]) if updated else 0
    target_mins = int(row["target_minutes_per_day"])
    return FocusSyncResponse(
        habit_id=payload.habit_id,
        date=payload.date,
        seconds_spent=total_secs,
        target_minutes_per_day=target_mins,
        completed=total_secs >= target_mins * 60,
    )


def _compute_focus_block_seconds(habit: sqlite3.Row | None, today_focus_secs: int) -> int:
    """Compute the next focus block duration capped by remaining daily target."""
    if habit is None:
        return 25 * 60
    focus_cap = int(habit["pomodoro_focus_minutes"] or 25) * 60
    target_secs = int(habit["target_minutes_per_day"] or 30) * 60
    remaining = target_secs - today_focus_secs
    if remaining > 0:
        return max(1, min(focus_cap, remaining))
    return focus_cap


def _credit_focus_seconds(
    conn: sqlite3.Connection,
    habit_id: int,
    today_key: str,
    delta_seconds: int,
) -> None:
    """Add elapsed focus seconds to focus_logs for (habit_id, today_key)."""
    if delta_seconds <= 0:
        return
    now_iso = datetime.now().isoformat(timespec="seconds")
    conn.execute(
        """
        INSERT INTO focus_logs (habit_id, focus_date, seconds_spent, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(habit_id, focus_date) DO UPDATE SET
            seconds_spent = focus_logs.seconds_spent + excluded.seconds_spent,
            updated_at = excluded.updated_at
        """,
        (habit_id, today_key, delta_seconds, now_iso),
    )


def _load_focus_habits_and_today(
    conn: sqlite3.Connection,
    today_key: str,
) -> tuple[list[sqlite3.Row], dict[int, int]]:
    """Return active focus_timer habits and their today_focus_seconds."""
    rows = conn.execute(
        """
        SELECT id, name, emoji, target_minutes_per_day, limit_unit,
               pomodoro_focus_minutes, pomodoro_break_minutes
        FROM habits
        WHERE archived_at IS NULL AND habit_type = 'focus_timer' AND target_minutes_per_day IS NOT NULL
        ORDER BY id DESC
        """
    ).fetchall()
    if not rows:
        return [], {}
    ids = [r["id"] for r in rows]
    placeholders = ",".join("?" for _ in ids)
    log_rows = conn.execute(
        f"SELECT habit_id, seconds_spent FROM focus_logs WHERE focus_date = ? AND habit_id IN ({placeholders})",
        [today_key, *ids],
    ).fetchall()
    today_map = {int(r["habit_id"]): int(r["seconds_spent"] or 0) for r in log_rows}
    return rows, today_map


def _ensure_pomodoro_row(
    conn: sqlite3.Connection,
    focus_rows: list[sqlite3.Row],
    today_map: dict[int, int],
) -> sqlite3.Row:
    """Ensure singleton pomodoro_state row exists and points to an active focus habit if any."""
    row = conn.execute("SELECT * FROM pomodoro_state WHERE id = 1").fetchone()
    default_habit = focus_rows[0] if focus_rows else None
    default_id = int(default_habit["id"]) if default_habit else None
    default_block = _compute_focus_block_seconds(
        default_habit,
        today_map.get(default_id, 0) if default_id else 0,
    )
    now_iso = datetime.now().isoformat(timespec="seconds")

    if row is None:
        conn.execute(
            """
            INSERT INTO pomodoro_state (
                id, habit_id, phase, status, target_end_ts,
                remaining_seconds, block_duration_seconds, sound_enabled, updated_at
            ) VALUES (1, ?, 'focus', 'idle', NULL, ?, ?, 1, ?)
            """,
            (default_id, default_block, default_block, now_iso),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM pomodoro_state WHERE id = 1").fetchone()
    elif row["habit_id"] is None and default_id is not None:
        conn.execute(
            """
            UPDATE pomodoro_state
            SET habit_id = ?, remaining_seconds = ?, block_duration_seconds = ?, updated_at = ?
            WHERE id = 1
            """,
            (default_id, default_block, default_block, now_iso),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM pomodoro_state WHERE id = 1").fetchone()
    return row  # type: ignore[return-value]


def _reconcile_pomodoro(
    conn: sqlite3.Connection,
    today_key: str,
    now_ms: int,
) -> tuple[sqlite3.Row, list[sqlite3.Row], dict[int, int]]:
    """Reconcile expired running Pomodoro phases and return fresh (state_row, focus_rows, today_map)."""
    focus_rows, today_map = _load_focus_habits_and_today(conn, today_key)
    row = _ensure_pomodoro_row(conn, focus_rows, today_map)
    habit_by_id = {int(r["id"]): r for r in focus_rows}

    if row["habit_id"] is not None and int(row["habit_id"]) not in habit_by_id:
        fallback = focus_rows[0] if focus_rows else None
        fid = int(fallback["id"]) if fallback else None
        fblock = _compute_focus_block_seconds(fallback, today_map.get(fid, 0) if fid else 0)
        conn.execute(
            """
            UPDATE pomodoro_state
            SET habit_id = ?, phase = 'focus', status = 'idle', target_end_ts = NULL,
                remaining_seconds = ?, block_duration_seconds = ?, updated_at = ?
            WHERE id = 1
            """,
            (fid, fblock, fblock, datetime.now().isoformat(timespec="seconds")),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM pomodoro_state WHERE id = 1").fetchone()  # type: ignore[assignment]

    if row["status"] == "running" and row["target_end_ts"] is not None:
        remaining = max(0, math.ceil((int(row["target_end_ts"]) - now_ms) / 1000))
        if remaining <= 0:
            habit = habit_by_id.get(int(row["habit_id"])) if row["habit_id"] is not None else None
            if row["phase"] == "focus":
                if habit is not None:
                    _credit_focus_seconds(
                        conn,
                        int(habit["id"]),
                        today_key,
                        int(row["block_duration_seconds"]),
                    )
                    today_map[int(habit["id"])] = today_map.get(int(habit["id"]), 0) + int(
                        row["block_duration_seconds"]
                    )
                break_secs = int(habit["pomodoro_break_minutes"] or 5) * 60 if habit else 5 * 60
                conn.execute(
                    """
                    UPDATE pomodoro_state
                    SET phase = 'break', status = 'idle', target_end_ts = NULL,
                        remaining_seconds = ?, block_duration_seconds = ?, updated_at = ?
                    WHERE id = 1
                    """,
                    (
                        break_secs,
                        break_secs,
                        datetime.now().isoformat(timespec="seconds"),
                    ),
                )
            else:
                next_block = _compute_focus_block_seconds(
                    habit,
                    today_map.get(int(habit["id"]), 0) if habit else 0,
                )
                conn.execute(
                    """
                    UPDATE pomodoro_state
                    SET phase = 'focus', status = 'idle', target_end_ts = NULL,
                        remaining_seconds = ?, block_duration_seconds = ?, updated_at = ?
                    WHERE id = 1
                    """,
                    (next_block, next_block, datetime.now().isoformat(timespec="seconds")),
                )
            conn.commit()
            row = conn.execute("SELECT * FROM pomodoro_state WHERE id = 1").fetchone()  # type: ignore[assignment]

    return row, focus_rows, today_map


def _build_pomodoro_response(
    row: sqlite3.Row,
    focus_rows: list[sqlite3.Row],
    today_map: dict[int, int],
    now_ms: int,
) -> PomodoroStateResponse:
    """Serialize authoritative Pomodoro state and active focus habits."""
    habit_by_id = {int(r["id"]): r for r in focus_rows}
    active_habit = habit_by_id.get(int(row["habit_id"])) if row["habit_id"] is not None else None
    if row["status"] == "running" and row["target_end_ts"] is not None:
        remaining = max(0, math.ceil((int(row["target_end_ts"]) - now_ms) / 1000))
    else:
        remaining = max(0, int(row["remaining_seconds"]))

    live_unsynced = 0
    if row["status"] == "running" and row["phase"] == "focus":
        live_unsynced = max(0, int(row["block_duration_seconds"]) - remaining)

    active_id = int(active_habit["id"]) if active_habit else None
    active_today = (today_map.get(active_id, 0) if active_id else 0) + live_unsynced
    target_mins = int(active_habit["target_minutes_per_day"]) if active_habit else 30

    summaries = []
    for h in focus_rows:
        hid = int(h["id"])
        secs = today_map.get(hid, 0) + (live_unsynced if hid == active_id else 0)
        t_mins = int(h["target_minutes_per_day"])
        summaries.append(
            FocusHabitSummary(
                id=hid,
                name=h["name"],
                emoji=h["emoji"],
                target_minutes_per_day=t_mins,
                limit_unit=h["limit_unit"] or "minutes",
                pomodoro_focus_minutes=int(h["pomodoro_focus_minutes"] or 25),
                pomodoro_break_minutes=int(h["pomodoro_break_minutes"] or 5),
                today_focus_seconds=secs,
                completed=secs >= t_mins * 60,
            )
        )

    return PomodoroStateResponse(
        habit_id=active_id,
        habit_name=active_habit["name"] if active_habit else None,
        habit_emoji=active_habit["emoji"] if active_habit else None,
        phase=row["phase"],
        status=row["status"],
        target_end_ts=int(row["target_end_ts"]) if row["target_end_ts"] is not None else None,
        remaining_seconds=remaining,
        block_duration_seconds=int(row["block_duration_seconds"]),
        today_focus_seconds=active_today,
        target_minutes_per_day=target_mins,
        limit_unit=active_habit["limit_unit"] or "minutes" if active_habit else "minutes",
        completed=active_today >= target_mins * 60 if active_habit else False,
        sound_enabled=bool(row["sound_enabled"]),
        server_now_ts=now_ms,
        focus_habits=summaries,
    )


@app.get("/api/pomodoro/state", response_model=PomodoroStateResponse)
def get_pomodoro_state(
    today: str | None = Query(default=None),
    conn: sqlite3.Connection = Depends(get_db),
) -> PomodoroStateResponse:
    """Return authoritative shared Pomodoro timer state."""
    today_key, _ = _parse_today_param(today)
    now_ms = int(time.time() * 1000)
    row, focus_rows, today_map = _reconcile_pomodoro(conn, today_key, now_ms)
    return _build_pomodoro_response(row, focus_rows, today_map, now_ms)


@app.post("/api/pomodoro/start", response_model=PomodoroStateResponse)
def start_pomodoro(
    payload: PomodoroActionRequest | None = None,
    conn: sqlite3.Connection = Depends(get_db),
) -> PomodoroStateResponse:
    """Start or resume the shared Pomodoro timer."""
    body = payload or PomodoroActionRequest()
    today_key, _ = _parse_today_param(body.today)
    now_ms = int(time.time() * 1000)
    row, focus_rows, today_map = _reconcile_pomodoro(conn, today_key, now_ms)
    habit_by_id = {int(r["id"]): r for r in focus_rows}

    target_habit_id = body.habit_id if body.habit_id is not None else row["habit_id"]
    if target_habit_id is None or int(target_habit_id) not in habit_by_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Focus-timer habit not found.")
    target_habit_id = int(target_habit_id)
    habit = habit_by_id[target_habit_id]

    sound_val = int(body.sound_enabled) if body.sound_enabled is not None else int(row["sound_enabled"])
    if row["status"] == "running":
        if body.sound_enabled is not None:
            conn.execute("UPDATE pomodoro_state SET sound_enabled = ? WHERE id = 1", (sound_val,))
            conn.commit()
            row = conn.execute("SELECT * FROM pomodoro_state WHERE id = 1").fetchone()  # type: ignore[assignment]
        return _build_pomodoro_response(row, focus_rows, today_map, now_ms)

    switched = row["habit_id"] != target_habit_id
    if switched or int(row["remaining_seconds"]) <= 0:
        block_secs = _compute_focus_block_seconds(habit, today_map.get(target_habit_id, 0))
        remaining = block_secs
        phase = "focus"
    else:
        block_secs = int(row["block_duration_seconds"])
        remaining = int(row["remaining_seconds"])
        phase = row["phase"]

    target_end_ts = now_ms + remaining * 1000
    conn.execute(
        """
        UPDATE pomodoro_state
        SET habit_id = ?, phase = ?, status = 'running', target_end_ts = ?,
            remaining_seconds = ?, block_duration_seconds = ?, sound_enabled = ?, updated_at = ?
        WHERE id = 1
        """,
        (
            target_habit_id,
            phase,
            target_end_ts,
            remaining,
            block_secs,
            sound_val,
            datetime.now().isoformat(timespec="seconds"),
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM pomodoro_state WHERE id = 1").fetchone()  # type: ignore[assignment]
    return _build_pomodoro_response(row, focus_rows, today_map, now_ms)


@app.post("/api/pomodoro/pause", response_model=PomodoroStateResponse)
def pause_pomodoro(
    payload: PomodoroActionRequest | None = None,
    conn: sqlite3.Connection = Depends(get_db),
) -> PomodoroStateResponse:
    """Pause the running Pomodoro timer and persist elapsed focus seconds."""
    body = payload or PomodoroActionRequest()
    today_key, _ = _parse_today_param(body.today)
    now_ms = int(time.time() * 1000)
    row, focus_rows, today_map = _reconcile_pomodoro(conn, today_key, now_ms)

    if row["status"] == "running" and row["target_end_ts"] is not None:
        remaining = max(0, math.ceil((int(row["target_end_ts"]) - now_ms) / 1000))
        elapsed = max(0, int(row["block_duration_seconds"]) - remaining)
        if row["phase"] == "focus" and row["habit_id"] is not None and elapsed > 0:
            hid = int(row["habit_id"])
            _credit_focus_seconds(conn, hid, today_key, elapsed)
            today_map[hid] = today_map.get(hid, 0) + elapsed
        conn.execute(
            """
            UPDATE pomodoro_state
            SET status = 'paused', target_end_ts = NULL, remaining_seconds = ?,
                block_duration_seconds = ?, updated_at = ?
            WHERE id = 1
            """,
            (remaining, remaining, datetime.now().isoformat(timespec="seconds")),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM pomodoro_state WHERE id = 1").fetchone()  # type: ignore[assignment]

    return _build_pomodoro_response(row, focus_rows, today_map, now_ms)


@app.post("/api/pomodoro/reset", response_model=PomodoroStateResponse)
def reset_pomodoro(
    payload: PomodoroActionRequest | None = None,
    conn: sqlite3.Connection = Depends(get_db),
) -> PomodoroStateResponse:
    """Reset the Pomodoro timer (and optionally switch active focus habit or sound)."""
    body = payload or PomodoroActionRequest()
    today_key, _ = _parse_today_param(body.today)
    now_ms = int(time.time() * 1000)
    row, focus_rows, today_map = _reconcile_pomodoro(conn, today_key, now_ms)
    habit_by_id = {int(r["id"]): r for r in focus_rows}

    if row["status"] == "running" and row["target_end_ts"] is not None and row["phase"] == "focus":
        remaining = max(0, math.ceil((int(row["target_end_ts"]) - now_ms) / 1000))
        elapsed = max(0, int(row["block_duration_seconds"]) - remaining)
        if row["habit_id"] is not None and elapsed > 0:
            hid = int(row["habit_id"])
            _credit_focus_seconds(conn, hid, today_key, elapsed)
            today_map[hid] = today_map.get(hid, 0) + elapsed

    target_habit_id = body.habit_id if body.habit_id is not None else row["habit_id"]
    if target_habit_id is not None and int(target_habit_id) not in habit_by_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Focus-timer habit not found.")
    habit = habit_by_id.get(int(target_habit_id)) if target_habit_id is not None else None
    block_secs = _compute_focus_block_seconds(
        habit,
        today_map.get(int(habit["id"]), 0) if habit else 0,
    )
    sound_val = int(body.sound_enabled) if body.sound_enabled is not None else int(row["sound_enabled"])

    conn.execute(
        """
        UPDATE pomodoro_state
        SET habit_id = ?, phase = 'focus', status = 'idle', target_end_ts = NULL,
            remaining_seconds = ?, block_duration_seconds = ?, sound_enabled = ?, updated_at = ?
        WHERE id = 1
        """,
        (
            int(habit["id"]) if habit else None,
            block_secs,
            block_secs,
            sound_val,
            datetime.now().isoformat(timespec="seconds"),
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM pomodoro_state WHERE id = 1").fetchone()  # type: ignore[assignment]
    return _build_pomodoro_response(row, focus_rows, today_map, now_ms)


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
    habit_ids = [h["id"] for h in all_habits]
    usage_map = _fetch_usage_by_habit(conn, habit_ids)
    focus_map = _fetch_focus_by_habit(conn, habit_ids)

    items: list[WidgetHabitItem] = []
    today_completed = 0
    top_streak = 0
    top_streak_habit = ""

    for row in all_habits:
        hid = row["id"]
        usage = usage_map.get(hid, {})
        focus = focus_map.get(hid, {})
        dates = all_logs.get(hid, set())

        if row["habit_type"] == "limit" and row["max_minutes_per_day"]:
            completed_dates = set(
                evaluate_limit_completed_dates(
                    usage,
                    row["max_minutes_per_day"],
                    row["created_at"],
                    [ref_date],  # type: ignore[list-item]
                    ref_date,  # type: ignore[arg-type]
                )
            )
        elif row["habit_type"] == "focus_timer" and row["target_minutes_per_day"]:
            completed_dates = evaluate_focus_completed_dates(
                focus,
                row["target_minutes_per_day"],
            )
        else:
            completed_dates = dates

        completed_today = today_key in completed_dates
        if completed_today:
            today_completed += 1

        streaks = _compute_habit_streaks(
            row,
            dates,
            usage,
            ref_date,  # type: ignore[arg-type]
            focus,
        )
        if streaks.current > top_streak:
            top_streak = streaks.current
            top_streak_habit = f"{row['emoji']} {row['name']}"

        items.append(
            WidgetHabitItem(
                id=int(hid),
                name=row["name"],
                emoji=row["emoji"],
                color=row["color"],
                habit_type=row["habit_type"],
                completed_today=completed_today,
                current_streak=streaks.current,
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
    count = seed_database(conn, force=True, reference_date=ref_date)  # type: ignore[arg-type]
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
