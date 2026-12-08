"""OCR and PDF text extraction service using PyMuPDF (fitz), pdfplumber, Pillow, and Tesseract."""

from __future__ import annotations

import io
import logging
import os
import shutil
from pathlib import Path
from typing import Any

import pymupdf
import pdfplumber
from PIL import Image, ImageOps
from pypdf import PdfReader
import pytesseract

logger = logging.getLogger("finsight.ocr")


def _find_tesseract_cmd() -> str | None:
    """Locate Tesseract binary from env var, PATH, or standard Windows install path."""
    configured = (os.getenv("TESSERACT_CMD") or "").strip()
    if configured and Path(configured).exists():
        return configured
    in_path = shutil.which("tesseract")
    if in_path:
        return in_path
    windows_default = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    if windows_default.exists():
        return str(windows_default)
    return None


def is_tesseract_available() -> bool:
    return _find_tesseract_cmd() is not None


def _ocr_pil_image(image: Image.Image) -> tuple[str, str | None]:
    """Run Tesseract OCR on a PIL Image if Tesseract is installed."""
    cmd = _find_tesseract_cmd()
    if not cmd:
        return "", "Tesseract OCR binary is not installed on this host."
    pytesseract.pytesseract.tesseract_cmd = cmd
    try:
        normalized = ImageOps.exif_transpose(image).convert("RGB")
        text = pytesseract.image_to_string(normalized) or ""
        return text.strip(), None
    except Exception as exc:
        logger.warning("Tesseract OCR failed: %s", exc)
        return "", f"Tesseract OCR failed: {type(exc).__name__}"


def _extract_pdf_text(file_bytes: bytes) -> dict[str, Any]:
    """Extract embedded text from PDF via PyMuPDF (with pdfplumber/pypdf fallback) and OCR for scans."""
    pages_text: list[str] = []
    page_count = 0
    method = "pymupdf"

    try:
        with pymupdf.open(stream=file_bytes, filetype="pdf") as doc:
            page_count = len(doc)
            for page in doc:
                txt = (page.get_text("text") or "").strip()
                if txt:
                    pages_text.append(txt)
    except Exception as exc:
        logger.warning("PyMuPDF text extraction failed, trying pdfplumber: %s", exc)

    if not pages_text:
        try:
            with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                page_count = max(page_count, len(pdf.pages))
                method = "pdfplumber"
                for page in pdf.pages:
                    text = (page.extract_text() or "").strip()
                    if text:
                        pages_text.append(text)
        except Exception as exc:
            logger.warning("pdfplumber failed, trying pypdf: %s", exc)

    if not pages_text:
        try:
            reader = PdfReader(io.BytesIO(file_bytes))
            page_count = max(page_count, len(reader.pages))
            method = "pypdf"
            for page in reader.pages:
                text = (page.extract_text() or "").strip()
                if text:
                    pages_text.append(text)
        except Exception as exc:
            logger.warning("pypdf failed: %s", exc)

    combined = "\n\n".join(pages_text).strip()
    warning: str | None = None

    if not combined:
        method = "pymupdf_render_ocr"
        ocr_pages: list[str] = []
        if is_tesseract_available():
            try:
                with pymupdf.open(stream=file_bytes, filetype="pdf") as doc:
                    page_count = max(page_count, len(doc))
                    for idx in range(min(len(doc), 5)):
                        pix = doc[idx].get_pixmap(dpi=200)
                        pil_img = Image.open(io.BytesIO(pix.tobytes("png")))
                        txt, err = _ocr_pil_image(pil_img)
                        if txt:
                            ocr_pages.append(txt)
                        elif err:
                            warning = err
                combined = "\n\n".join(ocr_pages).strip()
            except Exception as exc:
                warning = f"Scanned PDF rendering failed: {type(exc).__name__}"
        else:
            warning = (
                "Scanned PDF has no embedded text layer and Tesseract OCR binary is not installed; "
                "multimodal AI vision will be used if Gemini is configured."
            )

    return {
        "text": combined,
        "method": method,
        "pages": page_count or 1,
        "tesseractAvailable": is_tesseract_available(),
        "warning": warning,
    }


def _extract_image_text(file_bytes: bytes) -> dict[str, Any]:
    """Validate image and run Tesseract OCR if available."""
    try:
        image = Image.open(io.BytesIO(file_bytes))
        image.verify()
        image = Image.open(io.BytesIO(file_bytes))
    except Exception as exc:
        return {
            "text": "",
            "method": "image_invalid",
            "pages": 1,
            "tesseractAvailable": is_tesseract_available(),
            "warning": f"Could not decode image: {type(exc).__name__}",
        }

    text, warning = _ocr_pil_image(image)
    if not text and not warning:
        warning = "OCR extracted no readable text from image."
    return {
        "text": text,
        "method": "pytesseract" if text else "image_vision_only",
        "pages": 1,
        "tesseractAvailable": is_tesseract_available(),
        "warning": warning,
    }


def extract_document_text(file_bytes: bytes, mime_type: str) -> dict[str, Any]:
    """Extract raw text from PDF or image receipt/invoice bytes."""
    if mime_type == "application/pdf":
        return _extract_pdf_text(file_bytes)
    if mime_type in {"image/jpeg", "image/jpg", "image/png"}:
        return _extract_image_text(file_bytes)
    return {
        "text": "",
        "method": "unsupported",
        "pages": 0,
        "tesseractAvailable": is_tesseract_available(),
        "warning": f"Unsupported MIME type for OCR: {mime_type}",
    }
