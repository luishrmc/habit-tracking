"""Pytest fixtures providing isolated temporary SQLite databases and TestClient."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.database import init_db
from backend.main import app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """Provide a FastAPI TestClient backed by an isolated temporary SQLite file."""
    db_file = tmp_path / "test_habits.db"
    monkeypatch.setenv("DB_PATH", str(db_file))
    init_db()
    with TestClient(app) as test_client:
        yield test_client
