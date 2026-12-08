"""Deterministic Python Decimal financial validation engine for InvoicePilot."""

from __future__ import annotations

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any


TWO_PLACES = Decimal("0.01")


def to_decimal(value: Any, default: Decimal = Decimal("0.00")) -> Decimal:
    """Safely convert numeric or string values to quantized Decimal."""
    if value is None or value == "":
        return default
    if isinstance(value, Decimal):
        return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
    try:
        cleaned = str(value).replace(",", "").replace("₹", "").replace("$", "").strip()
        if not cleaned:
            return default
        return Decimal(cleaned).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError):
        return default


def to_float(value: Decimal) -> float:
    """Convert Decimal to 2-decimal float for JSON serialization."""
    return float(value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP))


def validate_invoice_financials(
    invoice: dict[str, Any],
    existing_invoices: list[dict[str, Any]] | None = None,
    *,
    rounding_tolerance: Decimal = Decimal("1.00"),
    require_gstin: bool = False,
    check_duplicates: bool = True,
) -> dict[str, Any]:
    """Run deterministic Decimal checks for line items, subtotal, GST, discount, total, missing fields, and duplicates."""
    existing_invoices = existing_invoices or []
    tolerance = to_decimal(rounding_tolerance, Decimal("1.00"))

    subtotal = to_decimal(invoice.get("subtotal"))
    gst_rate = to_decimal(invoice.get("gstRate"))
    gst_amount = to_decimal(invoice.get("gstAmount"))
    discount = to_decimal(invoice.get("discount"))
    stated_total = to_decimal(invoice.get("totalAmount"))

    line_items = invoice.get("lineItems") or []
    line_items_sum = Decimal("0.00")
    has_line_items = False
    line_math_mismatches: list[str] = []

    for idx, item in enumerate(line_items, start=1):
        if not isinstance(item, dict):
            continue
        has_line_items = True
        qty = to_decimal(item.get("qty"), Decimal("1.00"))
        unit_price = to_decimal(item.get("unitPrice"), Decimal("0.00"))
        expected_line = (qty * unit_price).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
        amount = item.get("amount")
        line_amt = to_decimal(amount) if amount not in (None, "") else expected_line
        if unit_price > Decimal("0.00") and abs(line_amt - expected_line) > tolerance:
            label = str(item.get("description") or f"Row {idx}")
            line_math_mismatches.append(
                f"{label}: {qty} x ₹{unit_price} = ₹{expected_line} (stated ₹{line_amt})"
            )
        line_items_sum += line_amt

    expected_gst = ((subtotal * gst_rate) / Decimal("100")).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
    expected_total = (subtotal + gst_amount - discount).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    total_diff = (stated_total - expected_total).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
    gst_diff = (gst_amount - expected_gst).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
    line_diff = (subtotal - line_items_sum).quantize(TWO_PLACES, rounding=ROUND_HALF_UP) if has_line_items else Decimal("0.00")

    missing_fields: list[str] = []
    if not str(invoice.get("vendorName") or "").strip():
        missing_fields.append("Vendor Name")
    if not str(invoice.get("invoiceNumber") or "").strip():
        missing_fields.append("Invoice Number")
    if not str(invoice.get("invoiceDate") or "").strip():
        missing_fields.append("Invoice Date")
    if stated_total <= Decimal("0.00"):
        missing_fields.append("Total Amount")
    if require_gstin and not str(invoice.get("gstin") or "").strip():
        missing_fields.append("Vendor GSTIN")

    inv_id = str(invoice.get("id") or "")
    inv_num = str(invoice.get("invoiceNumber") or "").strip().lower()
    vendor_name = str(invoice.get("vendorName") or "").strip().lower()

    is_duplicate = False
    if check_duplicates and inv_num and vendor_name:
        is_duplicate = any(
            str(other.get("id") or "") != inv_id
            and str(other.get("invoiceNumber") or "").strip().lower() == inv_num
            and str(other.get("vendorName") or "").strip().lower() == vendor_name
            for other in existing_invoices
        )

    total_ok = abs(total_diff) <= tolerance
    gst_ok = (gst_rate == Decimal("0.00") and gst_amount == Decimal("0.00")) or abs(gst_diff) <= tolerance
    line_items_ok = (not has_line_items) or subtotal == Decimal("0.00") or abs(line_diff) <= tolerance
    line_math_ok = len(line_math_mismatches) == 0

    checks = [
        {
            "id": "subtotal-tax-total",
            "label": "Subtotal + GST - Discount = Total",
            "passed": total_ok,
            "severity": "valid" if total_ok else "error",
            "expected": to_float(expected_total),
            "actual": to_float(stated_total),
            "difference": to_float(total_diff),
            "detail": (
                f"Invoice total matches deterministic sum within ₹{tolerance} tolerance."
                if total_ok
                else f"Stated total ₹{stated_total} differs from calculated ₹{expected_total} by ₹{abs(total_diff)}."
            ),
        },
        {
            "id": "gst-rate-check",
            "label": f"GST Calculation ({to_float(gst_rate)}% Rate)",
            "passed": gst_ok,
            "severity": "valid" if gst_ok else "error",
            "expected": to_float(expected_gst),
            "actual": to_float(gst_amount),
            "difference": to_float(gst_diff),
            "detail": (
                f"GST amount matches {to_float(gst_rate)}% of subtotal."
                if gst_ok
                else f"Expected GST ₹{expected_gst}, found ₹{gst_amount}."
            ),
        },
        {
            "id": "line-item-math",
            "label": "Quantity x Unit Price = Line Amount",
            "passed": line_math_ok,
            "severity": "valid" if line_math_ok else "error",
            "detail": (
                "All line item quantities and unit prices match line amounts."
                if line_math_ok
                else "; ".join(line_math_mismatches)
            ),
        },
        {
            "id": "line-items-sum",
            "label": "Line Items Sum vs. Subtotal",
            "passed": line_items_ok,
            "severity": "valid" if line_items_ok else "warning",
            "expected": to_float(line_items_sum),
            "actual": to_float(subtotal),
            "difference": to_float(line_diff),
            "detail": (
                "Line items match invoice subtotal."
                if line_items_ok
                else f"Line items sum (₹{line_items_sum}) differs from subtotal (₹{subtotal}) by ₹{abs(line_diff)}."
            ),
        },
        {
            "id": "required-fields",
            "label": "Required Metadata Completeness",
            "passed": len(missing_fields) == 0,
            "severity": "valid" if not missing_fields else ("error" if "Total Amount" in missing_fields else "warning"),
            "missingFields": missing_fields,
            "detail": (
                "All core receipt/invoice fields are present."
                if not missing_fields
                else f"Missing fields: {', '.join(missing_fields)}."
            ),
        },
        {
            "id": "duplicate-check",
            "label": "Duplicate Invoice Detection",
            "passed": not is_duplicate,
            "severity": "valid" if not is_duplicate else "error",
            "detail": (
                f"Duplicate detected: {invoice.get('invoiceNumber')} from {invoice.get('vendorName')} already exists."
                if is_duplicate
                else "No matching vendor + invoice number found in ledger."
            ),
        },
    ]

    error_count = sum(1 for c in checks if c["severity"] == "error")
    warning_count = sum(1 for c in checks if c["severity"] == "warning")
    validation_level = "error" if error_count > 0 else "warning" if warning_count > 0 else "valid"
    has_discrepancy = any(not check["passed"] for check in checks)

    return {
        "validationLevel": validation_level,
        "errorCount": error_count,
        "warningCount": warning_count,
        "checks": checks,
        "expectedTotal": to_float(expected_total),
        "expectedGst": to_float(expected_gst),
        "lineItemsSum": to_float(line_items_sum),
        "totalDifference": to_float(total_diff),
        "gstDifference": to_float(gst_diff),
        "missingFields": missing_fields,
        "isDuplicate": is_duplicate,
        "hasDiscrepancy": has_discrepancy,
    }


def resolve_invoice_status(
    invoice: dict[str, Any],
    validation: dict[str, Any],
    *,
    requested_status: str | None = None,
) -> str:
    """Determine authoritative invoice status after deterministic validation."""
    if requested_status == "rejected":
        return "rejected"
    if validation["isDuplicate"]:
        return "duplicate"
    if validation["errorCount"] > 0:
        return "discrepancy"
    if requested_status == "approved" and invoice.get("humanReviewed"):
        return "approved"
    if validation["missingFields"]:
        return "discrepancy"
    return "pending_review"
