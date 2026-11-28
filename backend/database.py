"""SQLite database connection lifecycle, PRAGMA setup, and schema initialization."""

from __future__ import annotations

import os
import sqlite3
from collections.abc import Iterator
from pathlib import Path

DEFAULT_DB_PATH = Path.home() / ".local" / "share" / "habit-tracking" / "habits.db"

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS habits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Health',
    emoji TEXT NOT NULL DEFAULT '🎯',
    color TEXT NOT NULL DEFAULT 'indigo',
    target_per_week INTEGER NOT NULL DEFAULT 7,
    habit_type TEXT NOT NULL DEFAULT 'positive',
    max_minutes_per_day INTEGER,
    limit_unit TEXT NOT NULL DEFAULT 'minutes',
    tracked_domains TEXT,
    target_minutes_per_day INTEGER,
    pomodoro_focus_minutes INTEGER NOT NULL DEFAULT 25,
    pomodoro_break_minutes INTEGER NOT NULL DEFAULT 5,
    created_at TEXT NOT NULL,
    archived_at TEXT
);

CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS completions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    completed_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(habit_id, completed_date)
);

CREATE TABLE IF NOT EXISTS domain_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    usage_date TEXT NOT NULL,
    domain TEXT NOT NULL,
    seconds_spent INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE(habit_id, usage_date, domain)
);

CREATE INDEX IF NOT EXISTS idx_completions_habit_date
    ON completions(habit_id, completed_date);

CREATE INDEX IF NOT EXISTS idx_completions_date
    ON completions(completed_date);

CREATE INDEX IF NOT EXISTS idx_domain_usage_habit_date
    ON domain_usage(habit_id, usage_date);

CREATE TABLE IF NOT EXISTS focus_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    focus_date TEXT NOT NULL,
    seconds_spent INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE(habit_id, focus_date)
);

CREATE INDEX IF NOT EXISTS idx_focus_logs_habit_date
    ON focus_logs(habit_id, focus_date);

CREATE TABLE IF NOT EXISTS habit_target_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    target_minutes INTEGER NOT NULL,
    effective_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(habit_id, effective_date)
);

CREATE INDEX IF NOT EXISTS idx_habit_target_history_habit_date
    ON habit_target_history(habit_id, effective_date);

CREATE TABLE IF NOT EXISTS pomodoro_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    habit_id INTEGER REFERENCES habits(id) ON DELETE SET NULL,
    phase TEXT NOT NULL DEFAULT 'focus',
    status TEXT NOT NULL DEFAULT 'idle',
    target_end_ts INTEGER,
    remaining_seconds INTEGER NOT NULL DEFAULT 1500,
    block_duration_seconds INTEGER NOT NULL DEFAULT 1500,
    sound_enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
);
"""

HABIT_MIGRATION_COLUMNS: tuple[tuple[str, str], ...] = (
    ("habit_type", "TEXT NOT NULL DEFAULT 'positive'"),
    ("max_minutes_per_day", "INTEGER"),
    ("limit_unit", "TEXT NOT NULL DEFAULT 'minutes'"),
    ("tracked_domains", "TEXT"),
    ("target_minutes_per_day", "INTEGER"),
    ("pomodoro_focus_minutes", "INTEGER NOT NULL DEFAULT 25"),
    ("pomodoro_break_minutes", "INTEGER NOT NULL DEFAULT 5"),
)

DEFAULT_CATEGORIES: tuple[tuple[str, str], ...] = (
    ("Health", "Health & Fitness"),
    ("Mindset", "Mindset"),
    ("Growth", "Learning & Growth"),
)


def get_db_path() -> Path:
    """Resolve the SQLite database path from DB_PATH or fall back to XDG data dir."""
    raw_path = os.environ.get("DB_PATH")
    if raw_path:
        return Path(raw_path).expanduser()
    return DEFAULT_DB_PATH


def get_connection(db_path: Path | None = None) -> sqlite3.Connection:
    """Open a SQLite connection with foreign keys and WAL mode enabled."""
    target_path = db_path or get_db_path()
    target_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


def init_db(conn: sqlite3.Connection | None = None) -> None:
    """Create database tables, indexes, and idempotent column migrations if missing."""
    owns_conn = conn is None
    active_conn = conn or get_connection()
    try:
        active_conn.executescript(SCHEMA_SQL)
        existing_cols = {
            row["name"]
            for row in active_conn.execute("PRAGMA table_info(habits)").fetchall()
        }
        for col_name, col_def in HABIT_MIGRATION_COLUMNS:
            if col_name not in existing_cols:
                active_conn.execute(f"ALTER TABLE habits ADD COLUMN {col_name} {col_def}")
        cat_count = active_conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
        if cat_count == 0:
            active_conn.executemany(
                "INSERT INTO categories (name, label, created_at) VALUES (?, ?, '1970-01-01T00:00:00')",
                DEFAULT_CATEGORIES,
            )
        active_conn.execute(
            """
            INSERT OR IGNORE INTO habit_target_history (habit_id, target_minutes, effective_date, created_at)
            SELECT
                h.id,
                CASE
                    WHEN h.habit_type = 'limit' THEN h.max_minutes_per_day
                    ELSE h.target_minutes_per_day
                END AS target_minutes,
                substr(h.created_at, 1, 10) AS effective_date,
                h.created_at
            FROM habits h
            WHERE h.habit_type IN ('limit', 'focus_timer')
              AND (
                  (h.habit_type = 'limit' AND COALESCE(h.max_minutes_per_day, 0) > 0)
                  OR (h.habit_type = 'focus_timer' AND COALESCE(h.target_minutes_per_day, 0) > 0)
              )
              AND NOT EXISTS (
                  SELECT 1 FROM habit_target_history th WHERE th.habit_id = h.id
              )
            """
        )
        active_conn.commit()
    finally:
        if owns_conn:
            active_conn.close()


def get_db() -> Iterator[sqlite3.Connection]:
    """FastAPI dependency yielding a per-request SQLite connection."""
    conn = get_connection()
    try:
        yield conn
    finally:
        conn.close()
