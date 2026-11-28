"""FastAPI application, REST API routes, and static frontend mounting."""

from __future__ import annotations

import sqlite3
from contextlib import asynccontextmanager
from datetime import date, datetime
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.database import get_db, init_db
from backend.models import (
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
    calculate_streaks,
    get_month_dates,
    get_week_dates,
    parse_local_date,
    prorate_monthly_target,
    resolve_reference_date,
)
from backend.seed import seed_database

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
SHORT_DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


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


def _build_habit_response(
    row: sqlite3.Row,
    all_dates: set[str],
    week_dates: set[str],
    ref_date: object,
) -> HabitResponse:
    """Construct a HabitResponse with computed streaks and week completions."""
    streaks = calculate_streaks(all_dates, reference_date=ref_date)  # type: ignore[arg-type]
    week_completed = sorted(d for d in all_dates if d in week_dates)
    return HabitResponse(
        id=row["id"],
        name=row["name"],
        category=row["category"],
        emoji=row["emoji"],
        color=row["color"],
        target_per_week=row["target_per_week"],
        created_at=row["created_at"],
        archived_at=row["archived_at"],
        current_streak=streaks.current,
        best_streak=streaks.best,
        completed_dates=week_completed,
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
    period_dates = {
        d.isoformat()
        for d in _resolve_period_dates(ref_date, period, week_offset, month_offset)  # type: ignore[arg-type]
    }
    row = conn.execute("SELECT * FROM habits WHERE id = ?", (habit_id,)).fetchone()
    logs = conn.execute(
        "SELECT completed_date FROM completions WHERE habit_id = ?",
        (habit_id,),
    ).fetchall()
    all_dates = {log["completed_date"] for log in logs}
    return _build_habit_response(row, all_dates, period_dates, ref_date)


def _parse_today_param(today: str | None) -> tuple[str, object]:
    """Parse optional YYYY-MM-DD query param or raise HTTP 400."""
    try:
        ref = resolve_reference_date(today)
        return ref.isoformat(), ref
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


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
    period_dates = {
        d.isoformat()
        for d in _resolve_period_dates(ref_date, period, week_offset, month_offset)  # type: ignore[arg-type]
    }
    habits, log_map = _fetch_habits_with_logs(
        conn,
        category=category,
        include_archived=include_archived,
        archived_only=archived_only,
    )

    return [
        _build_habit_response(row, log_map.get(row["id"], set()), period_dates, ref_date)
        for row in habits
    ]


@app.post("/api/habits", response_model=HabitResponse, status_code=status.HTTP_201_CREATED)
def create_habit(
    payload: HabitCreate,
    conn: sqlite3.Connection = Depends(get_db),
) -> HabitResponse:
    """Create a new daily habit."""
    now_iso = datetime.now().isoformat(timespec="seconds")
    cursor = conn.execute(
        """
        INSERT INTO habits (name, category, emoji, color, target_per_week, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            payload.name,
            payload.category,
            payload.emoji,
            payload.color,
            payload.target_per_week,
            now_iso,
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM habits WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return HabitResponse(
        id=row["id"],
        name=row["name"],
        category=row["category"],
        emoji=row["emoji"],
        color=row["color"],
        target_per_week=row["target_per_week"],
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
        "SELECT id, archived_at FROM habits WHERE id = ?",
        (habit_id,),
    ).fetchone()
    if row is None or row["archived_at"] is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")

    updates = payload.model_dump(exclude_unset=True)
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
    """Idempotently toggle a habit completion for a local YYYY-MM-DD date."""
    ref_date = resolve_reference_date(payload.today)
    target_date = parse_local_date(payload.completed_date)
    if target_date > ref_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot log completions for future dates.",
        )

    habit = conn.execute(
        "SELECT id FROM habits WHERE id = ? AND archived_at IS NULL",
        (payload.habit_id,),
    ).fetchone()
    if habit is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Habit not found.")

    existing = conn.execute(
        "SELECT id FROM completions WHERE habit_id = ? AND completed_date = ?",
        (payload.habit_id, payload.completed_date),
    ).fetchone()

    if existing is not None:
        conn.execute("DELETE FROM completions WHERE id = ?", (existing["id"],))
        conn.commit()
        return LogToggleResponse(
            habit_id=payload.habit_id,
            completed_date=payload.completed_date,
            completed=False,
        )

    now_iso = datetime.now().isoformat(timespec="seconds")
    conn.execute(
        "INSERT INTO completions (habit_id, completed_date, created_at) VALUES (?, ?, ?)",
        (payload.habit_id, payload.completed_date, now_iso),
    )
    conn.commit()
    return LogToggleResponse(
        habit_id=payload.habit_id,
        completed_date=payload.completed_date,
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

        streaks = calculate_streaks(dates, reference_date=ref_date)  # type: ignore[arg-type]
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
        streaks = calculate_streaks(all_logs.get(row["id"], set()), reference_date=ref_date)  # type: ignore[arg-type]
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


@app.post("/api/seed")
def reset_demo_seed(
    today: str | None = Query(default=None),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict[str, int]:
    """Reset and re-seed the database with 60-day sample habits."""
    _, ref_date = _parse_today_param(today)
    count = seed_database(conn, force=True, reference_date=ref_date)  # type: ignore[arg-type]
    return {"seeded": count}


if FRONTEND_DIR.is_dir():
    @app.middleware("http")
    async def disable_static_cache(request, call_next):
        """Prevent VS Code Simple Browser from serving stale cached frontend assets."""
        response = await call_next(request)
        if not request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
        return response

    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
