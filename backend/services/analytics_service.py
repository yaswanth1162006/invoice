"""Python Decimal analytics engine operating strictly on authenticated user DB records."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from services.categorization_service import normalize_category
from services.validation_service import to_decimal, to_float


def _invoice_month_key(invoice: dict[str, Any], now: datetime) -> str:
    """Resolve YYYY-MM from invoiceDate, falling back to createdAt timestamp."""
    raw_date = str(invoice.get("invoiceDate") or "").strip()
    if len(raw_date) >= 7 and raw_date[4] == "-" and raw_date[:4].isdigit() and raw_date[5:7].isdigit():
        return raw_date[:7]
    created_at = invoice.get("createdAt")
    if isinstance(created_at, (int, float)) and created_at > 0:
        dt = datetime.fromtimestamp(created_at, tz=timezone.utc)
        return dt.strftime("%Y-%m")
    return now.strftime("%Y-%m")


def _shift_month(year: int, month: int, offset: int) -> tuple[int, int]:
    total_months = year * 12 + (month - 1) + offset
    new_year, new_month_zero = divmod(total_months, 12)
    return new_year, new_month_zero + 1


def _month_label(month_key: str) -> str:
    try:
        dt = datetime.strptime(month_key, "%Y-%m")
        return dt.strftime("%b %Y")
    except ValueError:
        return month_key


def compute_user_analytics(
    invoices: list[dict[str, Any]],
    *,
    reference_now: datetime | None = None,
) -> dict[str, Any]:
    """Compute all dashboard, category, vendor, and monthly metrics using Python Decimal."""
    now = reference_now or datetime.now(timezone.utc)
    current_month_key = now.strftime("%Y-%m")
    prev_y, prev_m = _shift_month(now.year, now.month, -1)
    previous_month_key = f"{prev_y:04d}-{prev_m:02d}"

    total_expenses = Decimal("0.00")
    total_subtotal = Decimal("0.00")
    total_gst = Decimal("0.00")
    monthly_expenses = Decimal("0.00")
    previous_month_expenses = Decimal("0.00")
    paid_amount = Decimal("0.00")
    pending_amount = Decimal("0.00")
    rejected_amount = Decimal("0.00")
    eligible_input_gst = Decimal("0.00")

    paid_count = 0
    pending_count = 0
    flagged_count = 0
    rejected_count = 0

    category_totals: dict[str, dict[str, Any]] = {}
    vendor_totals: dict[str, dict[str, Any]] = {}
    monthly_buckets: dict[str, dict[str, Any]] = defaultdict(
        lambda: {
            "subtotal": Decimal("0.00"),
            "gst": Decimal("0.00"),
            "total": Decimal("0.00"),
            "count": 0,
        }
    )

    for inv in invoices:
        subtotal = to_decimal(inv.get("subtotal"))
        gst = to_decimal(inv.get("gstAmount"))
        total = to_decimal(inv.get("totalAmount"))
        status = str(inv.get("status") or "pending_review")
        month_key = _invoice_month_key(inv, now)

        total_expenses += total
        total_subtotal += subtotal
        total_gst += gst

        if month_key == current_month_key:
            monthly_expenses += total
        elif month_key == previous_month_key:
            previous_month_expenses += total

        if status == "approved":
            paid_amount += total
            paid_count += 1
        elif status == "rejected":
            rejected_amount += total
            rejected_count += 1
        else:
            pending_amount += total
            pending_count += 1
            if status in {"discrepancy", "duplicate"}:
                flagged_count += 1

        if str(inv.get("gstin") or "").strip() and status != "duplicate":
            eligible_input_gst += gst

        category = normalize_category(inv.get("category")) or "Other"
        if category not in category_totals:
            category_totals[category] = {
                "category": category,
                "count": 0,
                "subtotal": Decimal("0.00"),
                "gst": Decimal("0.00"),
                "total": Decimal("0.00"),
            }
        category_totals[category]["count"] += 1
        category_totals[category]["subtotal"] += subtotal
        category_totals[category]["gst"] += gst
        category_totals[category]["total"] += total

        vendor = str(inv.get("vendorName") or "").strip() or "Unidentified Vendor"
        if vendor not in vendor_totals:
            vendor_totals[vendor] = {
                "vendor": vendor,
                "shortName": " ".join(vendor.split()[:2]),
                "invoiceCount": 0,
                "subtotal": Decimal("0.00"),
                "gst": Decimal("0.00"),
                "total": Decimal("0.00"),
                "primaryCategory": category,
            }
        vendor_totals[vendor]["invoiceCount"] += 1
        vendor_totals[vendor]["subtotal"] += subtotal
        vendor_totals[vendor]["gst"] += gst
        vendor_totals[vendor]["total"] += total

        monthly_buckets[month_key]["subtotal"] += subtotal
        monthly_buckets[month_key]["gst"] += gst
        monthly_buckets[month_key]["total"] += total
        monthly_buckets[month_key]["count"] += 1

    # Always include the last 6 calendar months in chronological order (plus any earlier months if useful)
    last_6_keys: list[str] = []
    for offset in range(-5, 1):
        y, m = _shift_month(now.year, now.month, offset)
        last_6_keys.append(f"{y:04d}-{m:02d}")

    all_keys = sorted(set(last_6_keys) | set(monthly_buckets.keys()))
    # Keep up to the most recent 12 months
    recent_keys = all_keys[-12:]
    monthly_series = [
        {
            "monthKey": key,
            "month": _month_label(key),
            "subtotal": to_float(monthly_buckets[key]["subtotal"]),
            "gst": to_float(monthly_buckets[key]["gst"]),
            "total": to_float(monthly_buckets[key]["total"]),
            "count": monthly_buckets[key]["count"],
        }
        for key in recent_keys
    ]

    category_breakdown = []
    for item in sorted(category_totals.values(), key=lambda x: x["total"], reverse=True):
        share = (
            float(((item["total"] / total_expenses) * Decimal("100")).quantize(Decimal("0.1")))
            if total_expenses > Decimal("0.00")
            else 0.0
        )
        category_breakdown.append(
            {
                "category": item["category"],
                "count": item["count"],
                "subtotal": to_float(item["subtotal"]),
                "gst": to_float(item["gst"]),
                "total": to_float(item["total"]),
                "sharePercent": share,
            }
        )

    vendor_breakdown = [
        {
            "vendor": item["vendor"],
            "shortName": item["shortName"],
            "invoiceCount": item["invoiceCount"],
            "subtotal": to_float(item["subtotal"]),
            "gst": to_float(item["gst"]),
            "total": to_float(item["total"]),
            "primaryCategory": item["primaryCategory"],
        }
        for item in sorted(vendor_totals.values(), key=lambda x: x["total"], reverse=True)
    ]

    mom_diff = monthly_expenses - previous_month_expenses
    mom_percent: float | None = None
    if previous_month_expenses > Decimal("0.00"):
        mom_percent = float(((mom_diff / previous_month_expenses) * Decimal("100")).quantize(Decimal("0.1")))

    return {
        "currentMonth": current_month_key,
        "previousMonth": previous_month_key,
        "totalReceipts": len(invoices),
        "totalExpenses": to_float(total_expenses),
        "totalSubtotal": to_float(total_subtotal),
        "totalGst": to_float(total_gst),
        "monthlyExpenses": to_float(monthly_expenses),
        "previousMonthExpenses": to_float(previous_month_expenses),
        "monthOverMonthChange": to_float(mom_diff),
        "monthOverMonthPercent": mom_percent,
        "paidAmount": to_float(paid_amount),
        "paidCount": paid_count,
        "pendingAmount": to_float(pending_amount),
        "pendingCount": pending_count,
        "rejectedAmount": to_float(rejected_amount),
        "rejectedCount": rejected_count,
        "flaggedCount": flagged_count,
        "eligibleInputGst": to_float(eligible_input_gst),
        "highestCategory": category_breakdown[0] if category_breakdown else None,
        "topVendor": vendor_breakdown[0] if vendor_breakdown else None,
        "categoryBreakdown": category_breakdown,
        "vendorBreakdown": vendor_breakdown,
        "monthlySeries": monthly_series,
    }
