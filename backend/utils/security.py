"""Password hashing and JWT authentication helpers."""

from __future__ import annotations

import hashlib
import os
import secrets
import time
from typing import Any

import jwt

JWT_ALGORITHM = "HS256"
TOKEN_LIFETIME_SECONDS = 30 * 24 * 60 * 60
_FALLBACK_JWT_SECRET = secrets.token_urlsafe(32)


def _get_jwt_secret() -> str:
    """Return configured JWT_SECRET or a deterministic process-local secret."""
    configured = (os.getenv("JWT_SECRET") or "").strip()
    if configured:
        return configured
    return _FALLBACK_JWT_SECRET


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    iterations = 310_000
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algorithm, raw_iterations, raw_salt, expected = stored_hash.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(raw_salt), int(raw_iterations)
        ).hex()
    except (ValueError, TypeError):
        return False
    return secrets.compare_digest(actual, expected)


def create_jwt_token(user_id: str, email: str, display_name: str) -> tuple[str, str, float]:
    """Create a signed JWT access token plus a unique jti and expiry timestamp."""
    now = time.time()
    exp = now + TOKEN_LIFETIME_SECONDS
    jti = secrets.token_urlsafe(24)
    payload: dict[str, Any] = {
        "sub": user_id,
        "email": email,
        "name": display_name,
        "jti": jti,
        "iat": int(now),
        "exp": int(exp),
    }
    token = jwt.encode(payload, _get_jwt_secret(), algorithm=JWT_ALGORITHM)
    return token, jti, exp


def decode_jwt_token(token: str) -> dict[str, Any] | None:
    """Verify and decode a JWT access token; returns None if invalid or expired."""
    try:
        decoded = jwt.decode(token, _get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        return decoded if isinstance(decoded, dict) else None
    except jwt.PyJWTError:
        return None
