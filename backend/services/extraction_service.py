"""Structured invoice & receipt extraction service (AI + deterministic OCR fallback)."""

from __future__ import annotations

import json
import logging
import re
import secrets
from datetime import datetime
from decimal import Decimal
from typing import Any

from schemas import EXPENSE_CATEGORIES
from services.ai_service import (
    AIServiceError,
    generate_ai_from_document,
    generate_ai_response,
    get_configured_provider,
    get_providers_status,
)
from services.categorization_service import categorize_receipt, normalize_category
from services.ocr_service import extract_document_text
from services.validation_service import (
    resolve_invoice_status,
    to_decimal,
    to_float,
    validate_invoice_financials,
)

logger = logging.getLogger("finsight.extraction")

EXTRACTION_SYSTEM_PROMPT = (
    "You are an invoice and receipt data extraction engine. "
    "Extract only facts directly present in the document or OCR text. "
    "NEVER invent, guess, or fabricate missing values. "
    "If a field is absent or unreadable, set it to null (or empty string for missing text) "
    "and list its field name in 'uncertainFields' or 'missingFields'. "
    "Return ONLY valid JSON matching the requested schema."
)

EXTRACTION_PROMPT_TEMPLATE = """Extract structured receipt/invoice fields into valid JSON with these exact keys:
{{
  "vendorName": string or null,
  "vendorAddress": string or null,
  "gstin": string or null,
  "invoiceNumber": string or null,
  "invoiceDate": "YYYY-MM-DD" or null,
  "dueDate": "YYYY-MM-DD" or null,
  "paymentMethod": string or null (e.g. "UPI", "Credit Card", "Debit Card", "Cash", "Bank Transfer", "NetBanking", or null),
  "category": one of {categories},
  "subtotal": number or null,
  "gstRate": number or null (percentage, e.g. 18),
  "gstAmount": number or null,
  "taxAmount": number or null,
  "discount": number or null,
  "totalAmount": number or null,
  "lineItems": [
    {{ "description": string, "qty": number, "unitPrice": number, "amount": number }}
  ],
  "confidenceScore": number between 0 and 1,
  "uncertainFields": [string]
}}

Rules:
1. Do NOT invent missing values. Use null if not explicitly visible.
2. Monetary values must be plain numbers (no currency symbols or commas).
3. Use "YYYY-MM-DD" for dates when parseable.

OCR Extracted Text:
{ocr_text}
"""

_DATE_PATTERN = (
    r"\b(?:"
    r"\d{4}-\d{1,2}-\d{1,2}"
    r"|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}"
    r"|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|"
    r"Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|"
    r"Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+\d{4}"
    r"|\d{1,2}(?:st|nd|rd|th)?\s+"
    r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|"
    r"Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|"
    r"Dec(?:ember)?)[,]?\s+\d{4}"
    r")\b"
)


def _strip_json_fences(raw: str) -> dict[str, Any] | None:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if not match:
            return None
        try:
            parsed = json.loads(match.group(0))
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None


def _normalize_date(raw: str | None) -> str:
    if not raw or not isinstance(raw, str):
        return ""
    text = raw.strip()
    text = re.sub(r"(?<=\d)(st|nd|rd|th)\b", "", text, flags=re.IGNORECASE)
    for date_format in (
        "%Y-%m-%d",
        "%Y-%m-%d",
        "%d/%m/%Y",
        "%d-%m-%Y",
        "%d/%m/%y",
        "%d-%m-%y",
        "%B %d, %Y",
        "%B %d %Y",
        "%b %d, %Y",
        "%b %d %Y",
        "%d %B %Y",
        "%d %B, %Y",
        "%d %b %Y",
        "%d %b, %Y",
    ):
        try:
            return datetime.strptime(text, date_format).date().isoformat()
        except ValueError:
            continue
    return ""


def _parse_money(text: str, patterns: list[str]) -> float | None:
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE | re.MULTILINE)
        if match:
            raw_num = match.group(1).replace(",", "").strip()
            try:
                return float(Decimal(raw_num))
            except Exception:
                continue
    return None


def _heuristic_parse_ocr_text(ocr_text: str) -> dict[str, Any]:
    """Deterministic fallback parser when AI providers are not configured or fail."""
    lines = [line.strip() for line in ocr_text.splitlines() if line.strip()]
    vendor_name = ""
    skip_words = {"tax invoice", "invoice", "receipt", "bill", "original", "cash memo"}
    for line in lines[:5]:
        if line.lower() not in skip_words and len(line) >= 3 and not re.fullmatch(r"[\d\W]+", line):
            vendor_name = line[:100]
            break

    gstin_match = re.search(r"\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b", ocr_text)
    gstin = gstin_match.group(1) if gstin_match else ""

    inv_match = re.search(
        r"(?:invoice\s*(?:no|number|#)|bill\s*(?:no|#)|receipt\s*(?:no|#))[:\s#-]*([A-Z0-9/-]{3,40})",
        ocr_text,
        flags=re.IGNORECASE,
    )
    invoice_number = inv_match.group(1).strip() if inv_match else ""

    date_matches = re.findall(_DATE_PATTERN, ocr_text, flags=re.IGNORECASE)
    invoice_date = _normalize_date(date_matches[0]) if date_matches else ""
    due_date = ""
    due_match = re.search(
        rf"due\s*date[:\s-]*({_DATE_PATTERN})",
        ocr_text,
        flags=re.IGNORECASE,
    )
    if due_match:
        due_date = _normalize_date(due_match.group(1))

    subtotal = _parse_money(
        ocr_text,
        [
            r"(?im)^[ \t]*(?:sub\s*total|subtotal|taxable[ \t]*(?:value|amount))[ \t]*(?:(?:[:=][ \t]*(?:₹|[$€£]|INR|USD|EUR)?)|(?:₹|[$€£]|INR|USD|EUR))[ \t]*([0-9][0-9,]*(?:\.\d{1,2})?)[ \t]*$",
            r"(?im)^[ \t]*(?:sub\s*total|subtotal|taxable[ \t]*(?:value|amount))[ \t]*\r?\n[ \t]*(?:(?:[:=][ \t]*(?:₹|[$€£]|INR|USD|EUR)?)|(?:₹|[$€£]|INR|USD|EUR))[ \t]*([0-9][0-9,]*(?:\.\d{1,2})?)[ \t]*$",
        ],
    )
    gst_amount = _parse_money(
        ocr_text,
        [
            r"(?im)^[ \t]*(?:igst|cgst\+sgst|gst(?!in)(?:[ \t]*@?[ \t]*\d+(?:\.\d+)?%?)?|tax(?:[ \t]*amount)?)[ \t]*(?:(?:[:=][ \t]*(?:₹|[$€£]|INR|USD|EUR)?)|(?:₹|[$€£]|INR|USD|EUR))[ \t]*([0-9][0-9,]*(?:\.\d{1,2})?)[ \t]*$",
            r"(?im)^[ \t]*(?:igst|cgst\+sgst|gst(?!in)(?:[ \t]*@?[ \t]*\d+(?:\.\d+)?%?)?|tax(?:[ \t]*amount)?)[ \t]*\r?\n[ \t]*(?:(?:[:=][ \t]*(?:₹|[$€£]|INR|USD|EUR)?)|(?:₹|[$€£]|INR|USD|EUR))[ \t]*([0-9][0-9,]*(?:\.\d{1,2})?)[ \t]*$",
        ],
    )
    discount = _parse_money(
        ocr_text,
        [
            r"(?im)^[ \t]*(?:discount|less[ \t]*discount)[ \t]*(?:(?:[:=][ \t]*(?:₹|[$€£]|INR|USD|EUR)?)|(?:₹|[$€£]|INR|USD|EUR))[ \t]*([0-9][0-9,]*(?:\.\d{1,2})?)[ \t]*$",
        ],
    )
    total_amount = _parse_money(
        ocr_text,
        [
            r"(?im)^[ \t]*(?:grand[ \t]*total|total[ \t]*(?:payable|amount|due)?|net[ \t]*payable|amount[ \t]*paid)[ \t]*(?:(?:[:=][ \t]*(?:₹|[$€£]|INR|USD|EUR)?)|(?:₹|[$€£]|INR|USD|EUR))[ \t]*([0-9][0-9,]*(?:\.\d{1,2})?)[ \t]*$",
            r"(?im)^[ \t]*(?:grand[ \t]*total|total[ \t]*(?:payable|amount|due)?|net[ \t]*payable|amount[ \t]*paid)[ \t]*\r?\n[ \t]*(?:(?:[:=][ \t]*(?:₹|[$€£]|INR|USD|EUR)?)|(?:₹|[$€£]|INR|USD|EUR))[ \t]*([0-9][0-9,]*(?:\.\d{1,2})?)[ \t]*$",
        ],
    )

    gst_rate_match = re.search(r"(?:gst|igst|cgst|tax)[^\n%]{0,20}?(\d{1,2}(?:\.\d+)?)\s*%", ocr_text, flags=re.IGNORECASE)
    gst_rate = float(gst_rate_match.group(1)) if gst_rate_match else 0.0

    payment_method = ""
    for method_label, kw in [
        ("UPI", r"\b(?:upi|gpay|phonepe|paytm)\b"),
        ("Credit Card", r"\bcredit\s*card\b"),
        ("Debit Card", r"\bdebit\s*card\b"),
        ("Bank Transfer", r"\b(?:neft|rtgs|imps|bank\s*transfer)\b"),
        ("Cash", r"\bcash\b"),
    ]:
        if re.search(kw, ocr_text, flags=re.IGNORECASE):
            payment_method = method_label
            break

    line_items: list[dict[str, Any]] = []
    for line in lines:
        item_match = re.match(
            r"^([A-Za-z][A-Za-z0-9 &()./-]{2,60}?)\s+(\d+(?:\.\d+)?)\s+[x*@]?\s*(?:₹|INR)?\s*([0-9,]+\.\d{1,2}|[0-9,]+)\s+(?:₹|INR)?\s*([0-9,]+\.\d{1,2}|[0-9,]+)$",
            line,
        )
        if item_match:
            desc, qty_s, price_s, amt_s = item_match.groups()
            if not any(word in desc.lower() for word in ("subtotal", "total", "gst", "discount")):
                line_items.append(
                    {
                        "description": desc.strip(),
                        "qty": float(qty_s),
                        "unitPrice": float(price_s.replace(",", "")),
                        "amount": float(amt_s.replace(",", "")),
                    }
                )

    if total_amount is not None and subtotal is None and gst_amount is None:
        subtotal = total_amount

    uncertain: list[str] = []
    if not vendor_name:
        uncertain.append("vendorName")
    if not invoice_number:
        uncertain.append("invoiceNumber")
    if not invoice_date:
        uncertain.append("invoiceDate")
    if total_amount is None:
        uncertain.append("totalAmount")
    if not line_items:
        uncertain.append("lineItems")

    return {
        "vendorName": vendor_name,
        "vendorAddress": "",
        "gstin": gstin,
        "invoiceNumber": invoice_number,
        "invoiceDate": invoice_date,
        "dueDate": due_date,
        "paymentMethod": payment_method,
        "subtotal": subtotal or 0.0,
        "gstRate": gst_rate,
        "gstAmount": gst_amount or 0.0,
        "discount": discount or 0.0,
        "totalAmount": total_amount or 0.0,
        "lineItems": line_items,
        "confidenceScore": 0.65 if ocr_text else 0.15,
        "uncertainFields": uncertain,
    }


def _normalize_line_items(raw_items: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_items, list):
        return []
    cleaned: list[dict[str, Any]] = []
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        desc = str(item.get("description") or item.get("name") or "").strip()
        if not desc:
            continue
        qty_dec = to_decimal(item.get("qty") if item.get("qty") is not None else item.get("quantity"), Decimal("1.00"))
        if qty_dec <= Decimal("0.00"):
            qty_dec = Decimal("1.00")
        unit_dec = to_decimal(item.get("unitPrice") if item.get("unitPrice") is not None else item.get("unit_price"))
        amt_raw = item.get("amount")
        amt_dec = to_decimal(amt_raw) if amt_raw not in (None, "") else (qty_dec * unit_dec)
        cleaned.append(
            {
                "description": desc[:200],
                "qty": to_float(qty_dec),
                "unitPrice": to_float(unit_dec),
                "amount": to_float(amt_dec),
            }
        )
    return cleaned


def extract_and_build_invoice(
    *,
    file_bytes: bytes,
    file_name: str,
    mime_type: str,
    existing_invoices: list[dict[str, Any]],
    user_settings: dict[str, Any],
    provider: str | None = None,
) -> dict[str, Any]:
    """Run OCR + AI extraction + categorization + Python Decimal validation on a receipt/invoice."""
    ocr_result = extract_document_text(file_bytes, mime_type)
    ocr_text = ocr_result.get("text") or ""
    text_pdf = mime_type == "application/pdf" and bool(ocr_text.strip())

    providers_status = get_providers_status()
    configured_map = {p["name"]: p["configured"] for p in providers_status["providers"]}
    chosen_provider = (
        provider
        or str(user_settings.get("preferredAiProvider") or "")
        or get_configured_provider()
    ).strip().lower()

    extracted: dict[str, Any] | None = None
    extraction_source = "pdf-text" if text_pdf else "ocr-heuristic"
    ai_warning: str | None = None

    prompt = EXTRACTION_PROMPT_TEMPLATE.format(
        categories=json.dumps(list(EXPENSE_CATEGORIES)),
        ocr_text=ocr_text[:8000] if ocr_text else "(No embedded OCR text extracted; inspect attached document directly.)",
    )

    if not text_pdf and (chosen_provider == "gemini" or (not configured_map.get(chosen_provider) and configured_map.get("gemini")) or (chosen_provider == "groq" and not ocr_text and configured_map.get("gemini"))) and configured_map.get("gemini"):
        try:
            ai_res = generate_ai_from_document(
                prompt=prompt,
                file_bytes=file_bytes,
                mime_type=mime_type,
                provider="gemini",
                system_prompt=EXTRACTION_SYSTEM_PROMPT,
            )
            extracted = _strip_json_fences(ai_res["response"])
            if extracted:
                extraction_source = f"gemini ({ai_res['model']})"
        except AIServiceError as exc:
            ai_warning = exc.message
            logger.warning("Gemini extraction failed: %s", exc.message)
    elif not text_pdf and chosen_provider == "groq" and configured_map.get("groq") and ocr_text:
        try:
            ai_res = generate_ai_response(
                prompt=prompt,
                provider="groq",
                system_prompt=EXTRACTION_SYSTEM_PROMPT,
            )
            extracted = _strip_json_fences(ai_res["response"])
            if extracted:
                extraction_source = f"groq ({ai_res['model']})"
        except AIServiceError as exc:
            ai_warning = exc.message
            logger.warning("Groq extraction failed: %s", exc.message)

    if extracted is None:
        if not any(configured_map.values()):
            ai_warning = ai_warning or "No AI API key configured in backend/.env; used deterministic OCR parser."
        extracted = _heuristic_parse_ocr_text(ocr_text)

    line_items = _normalize_line_items(extracted.get("lineItems"))
    vendor_name = str(extracted.get("vendorName") or "").strip()
    vendor_address = str(extracted.get("vendorAddress") or "").strip()
    gstin = str(extracted.get("gstin") or "").strip().upper()
    invoice_number = str(extracted.get("invoiceNumber") or "").strip()
    invoice_date = _normalize_date(extracted.get("invoiceDate"))
    due_date = _normalize_date(extracted.get("dueDate"))
    payment_method = str(extracted.get("paymentMethod") or "").strip()

    subtotal_dec = to_decimal(extracted.get("subtotal"))
    gst_rate_dec = to_decimal(extracted.get("gstRate"))
    raw_gst = extracted.get("gstAmount")
    if raw_gst is None:
        raw_gst = extracted.get("taxAmount")
    gst_amount_dec = to_decimal(raw_gst)
    discount_dec = to_decimal(extracted.get("discount"))
    total_dec = to_decimal(extracted.get("totalAmount"))

    if subtotal_dec == Decimal("0.00") and line_items:
        subtotal_dec = sum((to_decimal(item["amount"]) for item in line_items), Decimal("0.00"))
    if total_dec == Decimal("0.00") and subtotal_dec > Decimal("0.00"):
        total_dec = subtotal_dec + gst_amount_dec - discount_dec

    category = categorize_receipt(
        vendor_name=vendor_name,
        line_items=line_items,
        ocr_text=ocr_text,
        hint_category=normalize_category(extracted.get("category")),
    )

    uncertain_fields = [
        str(field).strip()
        for field in (extracted.get("uncertainFields") or [])
        if str(field).strip()
    ]
    if not vendor_name and "vendorName" not in uncertain_fields:
        uncertain_fields.append("vendorName")
    if not invoice_number and "invoiceNumber" not in uncertain_fields:
        uncertain_fields.append("invoiceNumber")
    if not invoice_date and "invoiceDate" not in uncertain_fields:
        uncertain_fields.append("invoiceDate")
    if total_dec <= Decimal("0.00") and "totalAmount" not in uncertain_fields:
        uncertain_fields.append("totalAmount")

    invoice_record: dict[str, Any] = {
        "id": f"inv-{secrets.token_hex(6)}",
        "fileName": file_name,
        "fileType": mime_type,
        "vendorName": vendor_name,
        "vendorAddress": vendor_address,
        "gstin": gstin,
        "invoiceNumber": invoice_number,
        "invoiceDate": invoice_date,
        "dueDate": due_date,
        "paymentMethod": payment_method,
        "category": category,
        "subtotal": to_float(subtotal_dec),
        "gstRate": to_float(gst_rate_dec),
        "gstAmount": to_float(gst_amount_dec),
        "discount": to_float(discount_dec),
        "totalAmount": to_float(total_dec),
        "lineItems": line_items,
        "confidenceScore": float(extracted.get("confidenceScore") or (0.9 if "gemini" in extraction_source or "groq" in extraction_source else 0.65)),
        "extractionSource": extraction_source,
        "uncertainFields": uncertain_fields,
        "ocrText": ocr_text,
        "ocrSnippet": (
            (ocr_text[:450] + ("..." if len(ocr_text) > 450 else ""))
            if ocr_text
            else (
                f"Processed directly via {extraction_source} multimodal vision."
                if extraction_source.startswith("gemini")
                else (ocr_result.get("warning") or "No OCR text extracted.")
            )
        ),
        "ocrMetadata": {
            "method": "gemini_vision" if (not ocr_text and extraction_source.startswith("gemini")) else ocr_result.get("method"),
            "pages": ocr_result.get("pages"),
            "warning": None if extraction_source.startswith(("gemini", "groq")) else (ocr_result.get("warning") or ai_warning),
        },
        "humanReviewed": False,
        "confirmedByUser": False,
        "reviewedBy": None,
        "reviewedAt": None,
        "aiSummary": (
            f"Extracted via {extraction_source}. "
            + (f"Uncertain/missing fields: {', '.join(uncertain_fields)}. " if uncertain_fields else "All core fields captured. ")
            + "Please review and confirm values in the extraction table."
        ),
    }

    validation = validate_invoice_financials(
        invoice_record,
        existing_invoices,
        rounding_tolerance=Decimal(str(user_settings.get("roundingTolerance", 1.0))),
        require_gstin=bool(user_settings.get("requireGstin", False)),
        check_duplicates=bool(user_settings.get("duplicateCheck", True)),
    )
    invoice_record["validation"] = validation
    invoice_record["missingFields"] = validation["missingFields"]
    invoice_record["status"] = resolve_invoice_status(invoice_record, validation)
    return invoice_record
