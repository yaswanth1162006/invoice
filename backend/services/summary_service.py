"""Structured 12-point AI Invoice Summary generator backed by Python Decimal validation."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from services.ai_service import (
    AIServiceError,
    generate_ai_response,
    get_configured_provider,
    get_providers_status,
)
from services.validation_service import to_decimal, validate_invoice_financials

SUMMARY_SYSTEM_PROMPT = (
    "You are an accounts payable financial analyst for InvoicePilot. "
    "Summarize the invoice professionally using ONLY verified invoice fields and Python Decimal validation outputs. "
    "NEVER invent missing fields or alter numbers. Return valid JSON."
)


def _format_inr(value: Any) -> str:
    return f"₹{to_decimal(value):,.2f}"


def _build_deterministic_summary(
    invoice: dict[str, Any],
    validation: dict[str, Any],
) -> dict[str, str]:
    vendor = str(invoice.get("vendorName") or "").strip() or "Unidentified Vendor (missing)"
    gstin = str(invoice.get("gstin") or "").strip()
    inv_num = str(invoice.get("invoiceNumber") or "").strip() or "Missing"
    inv_date = str(invoice.get("invoiceDate") or "").strip() or "Missing"
    due_date = str(invoice.get("dueDate") or "").strip() or "Not specified"
    payment_method = str(invoice.get("paymentMethod") or "").strip() or "Not specified"
    category = str(invoice.get("category") or "Other")

    items = invoice.get("lineItems") or []
    if items:
        item_names = [f"{it.get('description')} (x{it.get('qty', 1)})" for it in items[:5] if it.get("description")]
        product_overview = f"{len(items)} line item(s): " + ", ".join(item_names)
    else:
        product_overview = "No itemized product/service lines extracted from document."

    failed_checks = [c for c in validation.get("checks", []) if not c.get("passed")]
    missing_fields = validation.get("missingFields") or []
    uncertain_fields = invoice.get("uncertainFields") or []

    missing_combined = list(dict.fromkeys([*missing_fields, *uncertain_fields]))
    missing_text = ", ".join(missing_combined) if missing_combined else "None detected."

    math_discrepancies = [
        c["detail"]
        for c in failed_checks
        if c.get("id") in {"subtotal-tax-total", "gst-rate-check", "line-items-sum", "duplicate-check"}
    ]
    discrepancies_text = "; ".join(math_discrepancies) if math_discrepancies else "No arithmetic or duplicate discrepancies detected."

    if not failed_checks:
        observations = (
            f"All deterministic Decimal checks passed. Expected total {_format_inr(validation['expectedTotal'])} "
            f"matches stated total {_format_inr(invoice.get('totalAmount'))}."
        )
        recommended_action = (
            "Approved for human sign-off."
            if invoice.get("status") != "approved"
            else "Already approved by human reviewer for payment queue."
        )
    else:
        observations = f"{len(failed_checks)} validation check(s) require attention before payout approval."
        if validation.get("isDuplicate"):
            recommended_action = "Hold payment immediately and verify whether this invoice is a duplicate submission."
        elif math_discrepancies:
            recommended_action = "Verify line items, GST, and total against the original document and request vendor correction if needed."
        else:
            recommended_action = "Complete missing invoice metadata in the extraction review form before approving."

    return {
        "vendorOverview": f"{vendor}" + (f" (GSTIN: {gstin})" if gstin else " (GSTIN missing)") + f" • Payment: {payment_method}",
        "invoiceNumber": inv_num,
        "datesOverview": f"Invoice Date: {inv_date} | Due Date: {due_date}",
        "productOverview": product_overview,
        "subtotal": _format_inr(invoice.get("subtotal")),
        "gst": f"{_format_inr(invoice.get('gstAmount'))} ({invoice.get('gstRate', 0)}%)",
        "totalPayable": _format_inr(invoice.get("totalAmount")),
        "expenseCategory": category,
        "validationObservations": observations,
        "missingInformation": missing_text,
        "potentialDiscrepancies": discrepancies_text,
        "recommendedAction": recommended_action,
    }


def generate_structured_invoice_summary(
    *,
    invoice: dict[str, Any],
    all_invoices: list[dict[str, Any]],
    user_settings: dict[str, Any],
    provider: str | None = None,
) -> dict[str, Any]:
    """Generate a 12-point structured invoice summary grounded in Python Decimal validation."""
    validation = validate_invoice_financials(
        invoice,
        all_invoices,
        rounding_tolerance=Decimal(str(user_settings.get("roundingTolerance", 1.0))),
        require_gstin=bool(user_settings.get("requireGstin", False)),
        check_duplicates=bool(user_settings.get("duplicateCheck", True)),
    )
    baseline = _build_deterministic_summary(invoice, validation)

    providers_status = get_providers_status()
    configured_map = {p["name"]: p["configured"] for p in providers_status["providers"]}
    chosen_provider = (provider or get_configured_provider()).strip().lower()

    source = "python-decimal"
    if configured_map.get(chosen_provider):
        prompt = (
            "Refine the narrative fields ('vendorOverview', 'productOverview', 'validationObservations', "
            "'recommendedAction') in this 12-field invoice summary JSON so it reads like a concise executive AP brief. "
            "Do NOT alter monetary numbers, invoice number, dates, or missing fields.\n\n"
            f"Invoice Record:\n{json.dumps({k: v for k, v in invoice.items() if k != 'ocrText'}, ensure_ascii=False)}\n\n"
            f"Validation Output:\n{json.dumps(validation, ensure_ascii=False)}\n\n"
            f"Baseline 12-Point JSON:\n{json.dumps(baseline, ensure_ascii=False)}\n\n"
            "Return ONLY JSON with the exact 12 keys."
        )
        try:
            ai_res = generate_ai_response(
                prompt=prompt,
                provider=chosen_provider,
                system_prompt=SUMMARY_SYSTEM_PROMPT,
            )
            cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", ai_res["response"].strip(), flags=re.IGNORECASE)
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict):
                for key in ("vendorOverview", "productOverview", "validationObservations", "recommendedAction"):
                    if isinstance(parsed.get(key), str) and parsed[key].strip():
                        baseline[key] = parsed[key].strip()
                source = f"{ai_res['provider']} ({ai_res['model']})"
        except (AIServiceError, json.JSONDecodeError, ValueError):
            pass

    return {
        **baseline,
        "generatedBy": source,
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
    }
