"""SQLAlchemy engine and session management compatible with existing SQLite DBs."""

from __future__ import annotations

import os
from contextlib import contextmanager
from pathlib import Path
from typing import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

BACKEND_DIR = Path(__file__).resolve().parent
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./invoicepilot.db")
if not DATABASE_URL.startswith("sqlite:///"):
    raise ValueError("DATABASE_URL must use SQLite (sqlite:///...).")

_raw_loc = Path(DATABASE_URL[len("sqlite:///") :])
DEFAULT_DATABASE_PATH = _raw_loc if _raw_loc.is_absolute() else BACKEND_DIR / _raw_loc


class Base(DeclarativeBase):
    """Base class for SQLAlchemy ORM models."""


_engines: dict[str, tuple[object, sessionmaker[Session]]] = {}


def get_session_factory(db_path: Path | None = None) -> sessionmaker[Session]:
    """Return a cached SQLAlchemy sessionmaker bound to the given SQLite path."""
    resolved = (db_path or DEFAULT_DATABASE_PATH).resolve()
    key = str(resolved)
    if key not in _engines:
        resolved.parent.mkdir(parents=True, exist_ok=True)
        engine = create_engine(
            f"sqlite:///{resolved.as_posix()}",
            connect_args={"check_same_thread": False, "timeout": 30},
            poolclass=NullPool,
            future=True,
        )

        @event.listens_for(engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
        _engines[key] = (engine, factory)
    return _engines[key][1]


def init_sqlalchemy_tables(db_path: Path | None = None) -> None:
    """Create all ORM tables idempotently without disturbing existing rows."""
    import models.orm  # noqa: F401

    resolved = (db_path or DEFAULT_DATABASE_PATH).resolve()
    get_session_factory(resolved)
    engine, _ = _engines[str(resolved)]
    Base.metadata.create_all(bind=engine)


@contextmanager
def db_session(db_path: Path | None = None) -> Generator[Session, None, None]:
    """Provide a transactional SQLAlchemy Session scope."""
    factory = get_session_factory(db_path)
    session = factory()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
