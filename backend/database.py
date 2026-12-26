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
    total_pages INTEGER,
    pages_per_day INTEGER,
    starting_page INTEGER NOT NULL DEFAULT 1,
    config_json TEXT,
    time_slot TEXT NOT NULL DEFAULT 'anytime',
    sort_order INTEGER NOT NULL DEFAULT 0,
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

CREATE INDEX IF NOT EXISTS idx_completions_habit_date
    ON completions(habit_id, completed_date);

CREATE INDEX IF NOT EXISTS idx_completions_date
    ON completions(completed_date);

CREATE TABLE IF NOT EXISTS habit_log_meta (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    log_date TEXT NOT NULL,
    value REAL,
    meta_json TEXT,
    updated_at TEXT NOT NULL,
    UNIQUE(habit_id, log_date)
);

CREATE INDEX IF NOT EXISTS idx_habit_log_meta_habit_date
    ON habit_log_meta(habit_id, log_date);

CREATE TABLE IF NOT EXISTS medal_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER,
    habit_name TEXT NOT NULL,
    habit_emoji TEXT,
    habit_type TEXT NOT NULL,
    theme TEXT NOT NULL,
    tier_id TEXT NOT NULL,
    material TEXT NOT NULL,
    threshold INTEGER NOT NULL,
    first_unlocked_at TEXT NOT NULL,
    times_earned INTEGER NOT NULL DEFAULT 1,
    UNIQUE(habit_id, tier_id)
);
"""

HABIT_MIGRATION_COLUMNS: tuple[tuple[str, str], ...] = (
    ("habit_type", "TEXT NOT NULL DEFAULT 'positive'"),
    ("total_pages", "INTEGER"),
    ("pages_per_day", "INTEGER"),
    ("starting_page", "INTEGER NOT NULL DEFAULT 1"),
    ("config_json", "TEXT"),
    ("time_slot", "TEXT NOT NULL DEFAULT 'anytime'"),
    ("sort_order", "INTEGER NOT NULL DEFAULT 0"),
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
