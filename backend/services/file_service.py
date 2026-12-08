"""Safe file validation, sanitization, and local upload directory storage helpers."""

from __future__ import annotations

import re
from pathlib import Path

from fastapi import HTTPException

MAX_UPLOAD_BYTES = 15 * 1024 * 1024
UPLOADS_DIR = Path(__file__).resolve().parents[1] / "uploads"

ALLOWED_EXTENSIONS: dict[str, str] = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
}

ALLOWED_MIME_TYPES: set[str] = {
    "application/pdf",
    "image/jpeg",
    "image/jpg",
    "image/pjpeg",
    "image/png",
}


def sanitize_filename(raw_name: str | None) -> str:
    """Strip directory traversal paths and unsafe characters from uploaded filenames."""
    base = (raw_name or "receipt").replace("\\", "/").rsplit("/", 1)[-1].strip()
    cleaned = re.sub(r"[^A-Za-z0-9._ -]", "_", base)
    return (cleaned[:255] or "receipt").lstrip(".") or "receipt"


def _matches_magic_bytes(content: bytes, ext: str) -> bool:
    """Verify file header magic bytes match the declared PDF, JPEG, or PNG format."""
    if not content:
        return False
    if ext == ".pdf":
        return content[:5] == b"%PDF-" or b"%PDF-" in content[:1024]
    if ext in {".jpg", ".jpeg"}:
        return content[:3] == b"\xff\xd8\xff"
    if ext == ".png":
        return content[:8] == b"\x89PNG\r\n\x1a\n"
    return False


def validate_receipt_upload(
    filename: str | None,
    content_type: str | None,
    content: bytes,
    *,
    strict_magic: bool = True,
) -> tuple[str, str]:
    """Validate receipt upload extension, MIME type, size, and magic bytes."""
    if len(content) == 0:
        raise HTTPException(status_code=422, detail="Uploaded file is empty.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Files must be 15 MB or smaller.")

    safe_name = sanitize_filename(filename)
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail="Unsupported file format. Please upload PDF, JPG, JPEG, or PNG receipts.",
        )

    normalized_mime = (content_type or "").split(";", 1)[0].strip().lower()
    if normalized_mime and normalized_mime not in ALLOWED_MIME_TYPES and normalized_mime != "application/octet-stream":
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported MIME type '{normalized_mime}'. Allowed formats: PDF, JPG, PNG.",
        )

    if strict_magic and not _matches_magic_bytes(content, ext):
        raise HTTPException(
            status_code=422,
            detail=f"File content does not match a valid {ext.lstrip('.').upper()} file.",
        )

    canonical_mime = ALLOWED_EXTENSIONS[ext]
    return safe_name, canonical_mime


def save_upload_to_disk(user_id: str, invoice_id: str, safe_name: str, content: bytes) -> Path:
    """Store a verified copy of an uploaded invoice safely inside backend/uploads/<user_id>/."""
    safe_user = re.sub(r"[^A-Za-z0-9_-]", "_", user_id)
    safe_inv = re.sub(r"[^A-Za-z0-9_-]", "_", invoice_id)
    user_dir = UPLOADS_DIR / safe_user
    user_dir.mkdir(parents=True, exist_ok=True)
    target = (user_dir / f"{safe_inv}_{safe_name}").resolve()
    if not str(target).startswith(str(UPLOADS_DIR.resolve())):
        raise HTTPException(status_code=400, detail="Invalid upload storage path.")
    target.write_bytes(content)
    return target


def remove_upload_from_disk(user_id: str, invoice_id: str) -> None:
    """Delete any stored upload files for the given user & invoice id."""
    safe_user = re.sub(r"[^A-Za-z0-9_-]", "_", user_id)
    safe_inv = re.sub(r"[^A-Za-z0-9_-]", "_", invoice_id)
    user_dir = UPLOADS_DIR / safe_user
    if not user_dir.exists():
        return
    for candidate in user_dir.glob(f"{safe_inv}_*"):
        candidate.unlink(missing_ok=True)
