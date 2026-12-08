"""AI Expense Assistant backed by Python Decimal calculations and Gemini/Groq."""

from __future__ import annotations

import json
import re
from decimal import Decimal
from typing import Any

from services.ai_service import (
    AIServiceError,
    generate_ai_response,
    get_configured_provider,
    get_providers_status,
)
from services.analytics_service import compute_user_analytics
from services.validation_service import to_decimal, to_float, validate_invoice_financials

ASSISTANT_SYSTEM_PROMPT = (
    "You are the InvoicePilot AI Expense Assistant. "
    "You MUST answer using ONLY the pre-computed Python Decimal financial facts and receipt records provided. "
    "NEVER perform your own arithmetic or invent figures, vendors, or dates. "
    "Format INR currency clearly (e.g. ₹1,250.00). Be concise, accurate, and helpful. "
    "Never claim to approve or execute payments automatically."
)


def _format_inr(amount: float | Decimal) -> str:
    val = to_decimal(amount)
    return f"₹{val:,.2f}"


def _extract_threshold_query(query: str) -> tuple[str, Decimal] | None:
    """Detect queries like 'above ₹1,000', 'over 500', 'under 2000', 'below ₹500'."""
    above = re.search(r"(?:above|over|greater than|more than|>)\s*[₹$]?\s*([0-9,]+(?:\.\d{1,2})?)", query, re.IGNORECASE)
    if above:
        return "above", to_decimal(above.group(1))
    below = re.search(r"(?:below|under|less than|<)\s*[₹$]?\s*([0-9,]+(?:\.\d{1,2})?)", query, re.IGNORECASE)
    if below:
        return "below", to_decimal(below.group(1))
    return None


def _build_deterministic_answer(
    query: str,
    invoices: list[dict[str, Any]],
    analytics: dict[str, Any],
    threshold_matches: list[dict[str, Any]],
    threshold_info: tuple[str, Decimal] | None,
) -> str:
    if not invoices:
        return "You do not have any saved receipts or invoices yet. Upload a receipt first so I can analyze your expenses."

    q = query.lower()

    if threshold_info is not None:
        direction, threshold = threshold_info
        if not threshold_matches:
            return f"No receipts were found {direction} {_format_inr(threshold)} in your saved records."
        lines = [
            f"• **{inv.get('vendorName') or inv.get('fileName')}** ({inv.get('invoiceNumber') or 'No Inv #'}) — {_format_inr(inv.get('totalAmount', 0))} on {inv.get('invoiceDate') or 'Unknown date'} [{inv.get('category') or 'Other'}]"
            for inv in threshold_matches[:15]
        ]
        total_matched = sum((to_decimal(inv.get("totalAmount")) for inv in threshold_matches), Decimal("0.00"))
        return (
            f"Found **{len(threshold_matches)} receipt(s)** {direction} {_format_inr(threshold)} "
            f"(combined total: **{_format_inr(total_matched)}**):\n\n" + "\n".join(lines)
        )

    if "compare" in q or "last month" in q:
        cur = analytics["monthlyExpenses"]
        prev = analytics["previousMonthExpenses"]
        diff = analytics["monthOverMonthChange"]
        pct = analytics["monthOverMonthPercent"]
        pct_text = f" ({pct:+.1f}%)" if pct is not None else ""
        direction = "higher" if diff > 0 else "lower" if diff < 0 else "the same"
        return (
            f"**Monthly Expense Comparison**\n"
            f"• Current Month ({analytics['currentMonth']}): **{_format_inr(cur)}**\n"
            f"• Previous Month ({analytics['previousMonth']}): **{_format_inr(prev)}**\n"
            f"• Difference: **{_format_inr(abs(diff))}** {direction}{pct_text}"
        )

    if "this month" in q or ("monthly" in q and "summarize" in q) or "month" in q:
        if "summarize" in q or "summary" in q:
            series_lines = [
                f"• **{m['month']}** ({m['count']} receipt(s)): **{_format_inr(m['total'])}** (GST: {_format_inr(m['gst'])})"
                for m in analytics["monthlySeries"]
                if m["count"] > 0
            ]
            if not series_lines:
                series_lines = [f"• **{analytics['currentMonth']}**: {_format_inr(analytics['monthlyExpenses'])}"]
            return (
                f"**Monthly Expense Summary**\n"
                f"• Current Month ({analytics['currentMonth']}): **{_format_inr(analytics['monthlyExpenses'])}**\n"
                f"• Total Across All Months: **{_format_inr(analytics['totalExpenses'])}** across {analytics['totalReceipts']} receipt(s)\n\n"
                + "\n".join(series_lines)
            )
        return (
            f"In **{analytics['currentMonth']}**, you spent **{_format_inr(analytics['monthlyExpenses'])}** "
            f"(compared to {_format_inr(analytics['previousMonthExpenses'])} in {analytics['previousMonth']})."
        )

    if "category" in q or "categories" in q:
        top_cat = analytics.get("highestCategory")
        if not top_cat:
            return "No categorized expenses were found."
        lines = [
            f"• **{c['category']}**: {_format_inr(c['total'])} ({c['count']} receipt(s), {c['sharePercent']}%)"
            for c in analytics["categoryBreakdown"]
        ]
        return (
            f"Your highest expense category is **{top_cat['category']}** at **{_format_inr(top_cat['total'])}** "
            f"({top_cat['sharePercent']}% of total spend).\n\n**Category Breakdown:**\n" + "\n".join(lines)
        )

    if "vendor" in q or "shop" in q or "merchant" in q:
        vendors = analytics.get("vendorBreakdown") or []
        if not vendors:
            return "No vendor data found in your receipts."
        lines = [
            f"• **{v['vendor']}**: {_format_inr(v['total'])} ({v['invoiceCount']} receipt(s))"
            for v in vendors[:8]
        ]
        return f"Top vendor is **{vendors[0]['vendor']}** with **{_format_inr(vendors[0]['total'])}**.\n\n" + "\n".join(lines)

    if "discrepanc" in q or "mismatch" in q or "duplicate" in q or "flagged" in q:
        flagged = []
        for inv in invoices:
            val = inv.get("validation") or validate_invoice_financials(inv, invoices)
            if val.get("hasDiscrepancy"):
                reasons = [c["detail"] for c in val.get("checks", []) if not c["passed"]]
                flagged.append(f"• **{inv.get('vendorName') or inv.get('fileName')}** ({inv.get('invoiceNumber') or 'No Inv #'}): {'; '.join(reasons)}")
        if not flagged:
            return "All saved receipts pass deterministic subtotal, GST, completeness, and duplicate checks."
        return f"Found **{len(flagged)} flagged receipt(s)**:\n\n" + "\n".join(flagged)

    if "pending" in q or "paid" in q or "approved" in q:
        pending_list = [inv for inv in invoices if inv.get("status") != "approved" and inv.get("status") != "rejected"]
        if "pending" in q and ("show" in q or "list" in q or "which" in q):
            if not pending_list:
                return "There are no pending invoices awaiting review or payment."
            lines = [
                f"• **{inv.get('vendorName') or inv.get('fileName')}** ({inv.get('invoiceNumber') or 'No Inv #'}) — {_format_inr(inv.get('totalAmount', 0))} [{inv.get('status', 'pending_review').replace('_', ' ')}]"
                for inv in pending_list[:15]
            ]
            return (
                f"Found **{len(pending_list)} pending invoice(s)** totaling **{_format_inr(analytics['pendingAmount'])}**:\n\n"
                + "\n".join(lines)
            )
        return (
            f"**Payment Status Summary**\n"
            f"• Paid / Approved: **{_format_inr(analytics['paidAmount'])}** ({analytics['paidCount']} receipt(s))\n"
            f"• Pending Approval / Review: **{_format_inr(analytics['pendingAmount'])}** ({analytics['pendingCount']} receipt(s))"
        )

    top_cat = analytics.get("highestCategory")
    top_vendor = analytics.get("topVendor")
    return (
        f"**Expense Ledger Overview ({analytics['totalReceipts']} Receipts)**\n"
        f"• Total Expenses: **{_format_inr(analytics['totalExpenses'])}** (GST: {_format_inr(analytics['totalGst'])})\n"
        f"• This Month ({analytics['currentMonth']}): **{_format_inr(analytics['monthlyExpenses'])}**\n"
        f"• Paid / Approved: **{_format_inr(analytics['paidAmount'])}** • Pending: **{_format_inr(analytics['pendingAmount'])}**\n"
        f"• Highest Category: **{top_cat['category'] if top_cat else 'N/A'}** ({_format_inr(top_cat['total']) if top_cat else '₹0.00'})\n"
        f"• Top Vendor: **{top_vendor['vendor'] if top_vendor else 'N/A'}** ({_format_inr(top_vendor['total']) if top_vendor else '₹0.00'})"
    )


def answer_expense_query(
    *,
    query: str,
    invoices: list[dict[str, Any]],
    provider: str | None = None,
) -> dict[str, Any]:
    """Compute exact Python Decimal metrics from DB records and answer using Gemini/Groq or deterministic fallback."""
    analytics = compute_user_analytics(invoices)
    threshold_info = _extract_threshold_query(query)
    threshold_matches: list[dict[str, Any]] = []
    if threshold_info is not None:
        direction, threshold = threshold_info
        for inv in invoices:
            amt = to_decimal(inv.get("totalAmount"))
            if (direction == "above" and amt > threshold) or (direction == "below" and amt < threshold):
                threshold_matches.append(inv)

    deterministic_answer = _build_deterministic_answer(
        query,
        invoices,
        analytics,
        threshold_matches,
        threshold_info,
    )

    providers_status = get_providers_status()
    configured_map = {p["name"]: p["configured"] for p in providers_status["providers"]}
    chosen_provider = (provider or get_configured_provider()).strip().lower()

    if not configured_map.get(chosen_provider):
        return {
            "answer": deterministic_answer,
            "provider": "python-decimal",
            "model": "deterministic",
            "mode": "deterministic-fallback",
            "analytics": analytics,
        }

    compact_records = [
        {
            "invoiceNumber": inv.get("invoiceNumber"),
            "vendorName": inv.get("vendorName"),
            "invoiceDate": inv.get("invoiceDate"),
            "category": inv.get("category"),
            "subtotal": inv.get("subtotal"),
            "gstAmount": inv.get("gstAmount"),
            "totalAmount": inv.get("totalAmount"),
            "status": inv.get("status"),
            "paymentMethod": inv.get("paymentMethod"),
        }
        for inv in invoices[:40]
    ]

    fact_payload = {
        "pythonComputedAnalytics": analytics,
        "thresholdFilterMatches": [
            {
                "vendorName": m.get("vendorName"),
                "invoiceNumber": m.get("invoiceNumber"),
                "invoiceDate": m.get("invoiceDate"),
                "totalAmount": m.get("totalAmount"),
                "category": m.get("category"),
            }
            for m in threshold_matches[:20]
        ]
        if threshold_info
        else None,
        "recentReceipts": compact_records,
    }

    prompt = (
        f"Authenticated user's Python-verified expense facts:\n"
        f"{json.dumps(fact_payload, ensure_ascii=False, indent=2)}\n\n"
        f"User Question: {query}\n\n"
        "Answer accurately using ONLY the verified numbers above."
    )

    try:
        ai_res = generate_ai_response(
            prompt=prompt,
            provider=chosen_provider,
            system_prompt=ASSISTANT_SYSTEM_PROMPT,
        )
        return {
            "answer": ai_res["response"],
            "provider": ai_res["provider"],
            "model": ai_res["model"],
            "mode": "ai-grounded",
            "analytics": analytics,
        }
    except AIServiceError:
        return {
            "answer": deterministic_answer,
            "provider": "python-decimal",
            "model": "deterministic",
            "mode": "deterministic-fallback",
            "analytics": analytics,
        }
