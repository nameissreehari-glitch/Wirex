import sqlite3
from contextlib import contextmanager
from pathlib import Path

from app.config import PROJECT_ROOT, settings


@contextmanager
def connection():
    path = Path(settings.database_path)
    if not path.is_absolute():
        path = PROJECT_ROOT / path
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    try:
        yield db
        db.commit()
    finally:
        db.close()


def initialize() -> None:
    with connection() as db:
        db.execute(
            """CREATE TABLE IF NOT EXISTS experiments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                label TEXT NOT NULL,
                mode TEXT NOT NULL,
                started_at TEXT NOT NULL,
                ended_at TEXT,
                sample_count INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'running'
            )"""
        )


def list_experiments() -> list[dict]:
    with connection() as db:
        rows = db.execute("SELECT * FROM experiments ORDER BY id DESC").fetchall()
    return [dict(row) for row in rows]


def create_experiment(label: str, mode: str, started_at: str) -> dict:
    with connection() as db:
        cursor = db.execute(
            "INSERT INTO experiments(label, mode, started_at) VALUES (?, ?, ?)",
            (label, mode, started_at),
        )
        row = db.execute("SELECT * FROM experiments WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return dict(row)


def finish_experiment(experiment_id: int, ended_at: str, sample_count: int) -> dict | None:
    with connection() as db:
        db.execute(
            "UPDATE experiments SET ended_at = ?, sample_count = ?, status = 'stopped' "
            "WHERE id = ? AND status = 'running'",
            (ended_at, sample_count, experiment_id),
        )
        row = db.execute("SELECT * FROM experiments WHERE id = ?", (experiment_id,)).fetchone()
    return dict(row) if row else None


def delete_experiments() -> int:
    with connection() as db:
        cursor = db.execute("DELETE FROM experiments")
    return cursor.rowcount
