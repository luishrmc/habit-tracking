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
    created_at TEXT NOT NULL,
    archived_at TEXT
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
"""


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
    """Create database tables and indexes if they do not exist."""
    owns_conn = conn is None
    active_conn = conn or get_connection()
    try:
        active_conn.executescript(SCHEMA_SQL)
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
