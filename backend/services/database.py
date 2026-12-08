"""Database service backed by SQLAlchemy ORM models, SQLite, and revocable JWT sessions."""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Generator

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from database import db_session, init_sqlalchemy_tables
from models.orm import AuditLog, Invoice, SessionToken, User, UserSetting
from utils.security import (
    TOKEN_LIFETIME_SECONDS,
    create_jwt_token,
    decode_jwt_token,
    hash_password,
    verify_password,
)

BACKEND_DIR = Path(__file__).resolve().parents[1]
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./invoicepilot.db")
if not DATABASE_URL.startswith("sqlite:///"):
    raise ValueError("DATABASE_URL must use SQLite (sqlite:///...).")

database_location = Path(DATABASE_URL[len("sqlite:///") :])
DATABASE_PATH = database_location if database_location.is_absolute() else BACKEND_DIR / database_location
SESSION_LIFETIME_SECONDS = TOKEN_LIFETIME_SECONDS


def _connect() -> sqlite3.Connection:
    connection = sqlite3.connect(DATABASE_PATH, timeout=30)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


@contextmanager
def _connection() -> Generator[sqlite3.Connection, None, None]:
    connection = _connect()
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def init_db() -> None:
    init_sqlalchemy_tables(DATABASE_PATH)


def create_user(email: str, display_name: str, password: str) -> dict[str, str] | None:
    user_id = secrets.token_urlsafe(18)
    try:
        with db_session(DATABASE_PATH) as session:
            session.add(
                User(
                    id=user_id,
                    email=email,
                    display_name=display_name,
                    password_hash=hash_password(password),
                    created_at=time.time(),
                )
            )
    except IntegrityError:
        return None
    return {"id": user_id, "email": email, "displayName": display_name}


def get_user_by_email(email: str) -> tuple[dict[str, str], str] | None:
    with db_session(DATABASE_PATH) as session:
        user = session.execute(select(User).where(User.email == email)).scalar_one_or_none()
        if user is None:
            return None
        return (
            {"id": user.id, "email": user.email, "displayName": user.display_name},
            user.password_hash,
        )


def create_session(user_id: str) -> str:
    """Issue a signed JWT token and store its revocable token hash in SQLite."""
    with db_session(DATABASE_PATH) as session:
        user = session.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
        email = user.email if user else ""
        display_name = user.display_name if user else ""
        token, jti, expires_at = create_jwt_token(user_id, email, display_name)
        token_hash = hashlib.sha256(jti.encode("utf-8")).hexdigest()
        session.execute(delete(SessionToken).where(SessionToken.expires_at <= time.time()))
        session.add(SessionToken(token_hash=token_hash, user_id=user_id, expires_at=expires_at))
    return token


def _session_key_hash(token: str) -> str:
    decoded = decode_jwt_token(token)
    if decoded and isinstance(decoded.get("jti"), str):
        return hashlib.sha256(decoded["jti"].encode("utf-8")).hexdigest()
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def get_user_for_token(token: str) -> dict[str, str] | None:
    """Validate JWT (or legacy session token) and verify it has not been revoked."""
    decoded = decode_jwt_token(token)
    if "." in token and decoded is None:
        return None
    token_hash = _session_key_hash(token)
    now = time.time()
    with db_session(DATABASE_PATH) as session:
        row = session.execute(
            select(User)
            .join(SessionToken, SessionToken.user_id == User.id)
            .where(SessionToken.token_hash == token_hash, SessionToken.expires_at > now)
        ).scalar_one_or_none()
        if row is None:
            return None
        return {"id": row.id, "email": row.email, "displayName": row.display_name}


def delete_session(token: str) -> None:
    token_hash = _session_key_hash(token)
    with db_session(DATABASE_PATH) as session:
        session.execute(delete(SessionToken).where(SessionToken.token_hash == token_hash))


def _invoice_orm_to_dict(row: Invoice) -> dict[str, Any]:
    invoice = json.loads(row.payload)
    invoice.update(
        {
            "fileName": row.file_name,
            "fileType": row.file_type,
            "fileSize": row.file_size,
            "createdAt": row.created_at,
        }
    )
    return invoice


def list_invoices(user_id: str) -> list[dict[str, Any]]:
    with db_session(DATABASE_PATH) as session:
        rows = session.execute(
            select(Invoice).where(Invoice.user_id == user_id).order_by(Invoice.created_at.desc())
        ).scalars().all()
        return [_invoice_orm_to_dict(row) for row in rows]


def get_invoice(user_id: str, invoice_id: str) -> dict[str, Any] | None:
    with db_session(DATABASE_PATH) as session:
        row = session.execute(
            select(Invoice).where(Invoice.id == invoice_id, Invoice.user_id == user_id)
        ).scalar_one_or_none()
        return _invoice_orm_to_dict(row) if row is not None else None


def get_invoice_file(user_id: str, invoice_id: str) -> dict[str, Any] | None:
    with db_session(DATABASE_PATH) as session:
        row = session.execute(
            select(Invoice).where(Invoice.id == invoice_id, Invoice.user_id == user_id)
        ).scalar_one_or_none()
        if row is None:
            return None
        return {
            "fileName": row.file_name,
            "fileType": row.file_type,
            "fileSize": row.file_size,
            "fileContent": bytes(row.file_content),
        }


def create_invoice(
    user_id: str,
    invoice: dict[str, Any],
    file_name: str,
    file_type: str,
    file_content: bytes,
) -> dict[str, Any] | None:
    created_at = time.time()
    try:
        with db_session(DATABASE_PATH) as session:
            session.add(
                Invoice(
                    id=invoice["id"],
                    user_id=user_id,
                    payload=json.dumps(invoice, separators=(",", ":"), ensure_ascii=False),
                    file_name=file_name,
                    file_type=file_type,
                    file_size=len(file_content),
                    file_content=file_content,
                    created_at=created_at,
                )
            )
    except IntegrityError:
        return None
    result = dict(invoice)
    result.update(
        {"fileName": file_name, "fileType": file_type, "fileSize": len(file_content), "createdAt": created_at}
    )
    return result


def update_invoice(user_id: str, invoice_id: str, invoice: dict[str, Any]) -> dict[str, Any] | None:
    with db_session(DATABASE_PATH) as session:
        row = session.execute(
            select(Invoice).where(Invoice.id == invoice_id, Invoice.user_id == user_id)
        ).scalar_one_or_none()
        if row is None:
            return None
        row.payload = json.dumps(invoice, separators=(",", ":"), ensure_ascii=False)
        session.flush()
        return _invoice_orm_to_dict(row)


def delete_invoice(user_id: str, invoice_id: str) -> bool:
    with db_session(DATABASE_PATH) as session:
        result = session.execute(
            delete(Invoice).where(Invoice.id == invoice_id, Invoice.user_id == user_id)
        )
        return (result.rowcount or 0) > 0


DEFAULT_USER_SETTINGS: dict[str, Any] = {
    "defaultCurrency": "INR",
    "defaultGstRate": 18.0,
    "roundingTolerance": 1.0,
    "requireGstin": True,
    "duplicateCheck": True,
    "emailAlerts": True,
    "preferredAiProvider": "gemini",
}


def get_user_settings(user_id: str) -> dict[str, Any]:
    with db_session(DATABASE_PATH) as session:
        row = session.execute(
            select(UserSetting).where(UserSetting.user_id == user_id)
        ).scalar_one_or_none()
        if row is None:
            return dict(DEFAULT_USER_SETTINGS)
        stored = json.loads(row.settings_json)
        merged = dict(DEFAULT_USER_SETTINGS)
        merged.update(stored)
        return merged


def save_user_settings(user_id: str, settings: dict[str, Any]) -> dict[str, Any]:
    merged = dict(DEFAULT_USER_SETTINGS)
    merged.update(settings)
    now = time.time()
    serialized = json.dumps(merged, separators=(",", ":"), ensure_ascii=False)
    with db_session(DATABASE_PATH) as session:
        row = session.execute(
            select(UserSetting).where(UserSetting.user_id == user_id)
        ).scalar_one_or_none()
        if row is None:
            session.add(UserSetting(user_id=user_id, settings_json=serialized, updated_at=now))
        else:
            row.settings_json = serialized
            row.updated_at = now
    return merged


def record_audit_event(
    user_id: str,
    action: str,
    detail: str,
    actor: str,
    invoice_id: str | None = None,
) -> dict[str, Any]:
    event_id = f"aud-{secrets.token_urlsafe(10)}"
    created_at = time.time()
    with db_session(DATABASE_PATH) as session:
        session.add(
            AuditLog(
                id=event_id,
                user_id=user_id,
                invoice_id=invoice_id,
                action=action,
                detail=detail,
                actor=actor,
                created_at=created_at,
            )
        )
    return {
        "id": event_id,
        "invoiceId": invoice_id,
        "action": action,
        "detail": detail,
        "actor": actor,
        "createdAt": created_at,
    }


def list_audit_events(user_id: str, limit: int = 100) -> list[dict[str, Any]]:
    with db_session(DATABASE_PATH) as session:
        rows = session.execute(
            select(AuditLog)
            .where(AuditLog.user_id == user_id)
            .order_by(AuditLog.created_at.desc())
            .limit(limit)
        ).scalars().all()
        return [
            {
                "id": row.id,
                "invoiceId": row.invoice_id,
                "action": row.action,
                "detail": row.detail,
                "actor": row.actor,
                "createdAt": row.created_at,
            }
            for row in rows
        ]
