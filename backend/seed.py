"""Deterministic 60-day sample data generator for local testing and demos."""

from __future__ import annotations

import argparse
import random
import sqlite3
from datetime import date, datetime, timedelta

from backend.database import get_connection, init_db

SAMPLE_HABITS: list[dict[str, object]] = [
    {
        "name": "Morning Hydration (500ml)",
        "category": "Health",
        "emoji": "💧",
        "color": "sky",
        "target_per_week": 7,
        "probability": 0.90,
        "active_streak": 12,
        "include_today": True,
    },
    {
        "name": "30m Zone-2 Run",
        "category": "Health",
        "emoji": "🏃",
        "color": "emerald",
        "target_per_week": 5,
        "probability": 0.72,
        "active_streak": 4,
        "include_today": False,  # Exercises yesterday grace period
    },
    {
        "name": "Read 20 Pages",
        "category": "Growth",
        "emoji": "📖",
        "color": "indigo",
        "target_per_week": 6,
        "probability": 0.80,
        "active_streak": 7,
        "include_today": True,
    },
    {
        "name": "10m Mindfulness",
        "category": "Mindset",
        "emoji": "🧘",
        "color": "purple",
        "target_per_week": 7,
        "probability": 0.75,
        "active_streak": 0,
        "include_today": False,
    },
    {
        "name": "Deep Work Coding (90m)",
        "category": "Growth",
        "emoji": "💻",
        "color": "amber",
        "target_per_week": 5,
        "probability": 0.78,
        "active_streak": 5,
        "include_today": True,
    },
    {
        "name": "Evening Journal",
        "category": "Mindset",
        "emoji": "✍️",
        "color": "rose",
        "target_per_week": 5,
        "probability": 0.65,
        "active_streak": 2,
        "include_today": False,
    },
]


def seed_database(
    conn: sqlite3.Connection,
    *,
    force: bool = False,
    reference_date: date | None = None,
) -> int:
    """Populate SQLite with 60 days of deterministic sample habits and logs.

    Skips seeding if habits already exist unless ``force=True``.
    Returns the number of habits inserted.
    """
    init_db(conn)

    existing_count = conn.execute("SELECT COUNT(*) FROM habits").fetchone()[0]
    if existing_count > 0 and not force:
        return 0

    if force:
        conn.execute("DELETE FROM completions")
        conn.execute("DELETE FROM habits")

    today = reference_date or date.today()
    rng = random.Random(42)
    now_iso = datetime.now().isoformat(timespec="seconds")

    inserted = 0
    for spec in SAMPLE_HABITS:
        cursor = conn.execute(
            """
            INSERT INTO habits (name, category, emoji, color, target_per_week, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                spec["name"],
                spec["category"],
                spec["emoji"],
                spec["color"],
                spec["target_per_week"],
                now_iso,
            ),
        )
        habit_id = cursor.lastrowid
        inserted += 1

        completed_dates: set[date] = set()
        prob = float(spec["probability"])  # type: ignore[arg-type]
        for offset in range(1, 60):
            candidate = today - timedelta(days=offset)
            if rng.random() < prob:
                completed_dates.add(candidate)

        # Guarantee deterministic recent streak shapes for demo & verification.
        active_len = int(spec["active_streak"])  # type: ignore[arg-type]
        include_today = bool(spec["include_today"])
        if active_len > 0:
            start_offset = 0 if include_today else 1
            for step in range(active_len):
                completed_dates.add(today - timedelta(days=start_offset + step))
            # Break the day immediately before the active streak so length is exact.
            completed_dates.discard(today - timedelta(days=start_offset + active_len))
        else:
            completed_dates.discard(today)
            completed_dates.discard(today - timedelta(days=1))

        conn.executemany(
            """
            INSERT OR IGNORE INTO completions (habit_id, completed_date, created_at)
            VALUES (?, ?, ?)
            """,
            [(habit_id, day.isoformat(), now_iso) for day in sorted(completed_dates)],
        )

    conn.commit()
    return inserted


def main() -> None:
    """CLI entrypoint for seeding the configured SQLite database."""
    parser = argparse.ArgumentParser(description="Seed sample habit tracking data.")
    parser.add_argument(
        "--force",
        action="store_true",
        help="Clear existing habits/completions before seeding.",
    )
    args = parser.parse_args()

    conn = get_connection()
    try:
        count = seed_database(conn, force=args.force)
        if count == 0:
            print("Database already contains habits. Use --force to reset and re-seed.")
        else:
            print(f"Seeded {count} sample habits with 60 days of history.")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
