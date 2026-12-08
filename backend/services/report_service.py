"""PDF and Excel (.xlsx) financial report generator backed by Python Decimal records."""

from __future__ import annotations

import io
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from services.analytics_service import compute_user_analytics
from services.validation_service import to_decimal, to_float


def _inr(value: Any) -> str:
    return f"INR {to_decimal(value):,.2f}"


def filter_invoices_for_report(
    invoices: list[dict[str, Any]],
    *,
    status: str | None = None,
    category: str | None = None,
    month: str | None = None,
) -> list[dict[str, Any]]:
    filtered = []
    for inv in invoices:
        if status and status != "all" and inv.get("status") != status:
            continue
        if category and category != "all" and inv.get("category") != category:
            continue
        if month and month != "all":
            inv_date = str(inv.get("invoiceDate") or "")
            if not inv_date.startswith(month):
                continue
        filtered.append(inv)
    return filtered


def generate_individual_invoice_pdf(invoice: dict[str, Any], user: dict[str, str]) -> bytes:
    """Generate an individual receipt/invoice audit PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=16 * mm, bottomMargin=16 * mm)
    styles = getSampleStyleSheet()
    elements: list[Any] = []

    elements.append(Paragraph("InvoicePilot — Receipt & Invoice Audit Report", styles["Title"]))
    elements.append(Paragraph(f"Account: {user.get('displayName', '')} ({user.get('email', '')}) | Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}", styles["Normal"]))
    elements.append(Spacer(1, 10))

    meta_rows = [
        ["Vendor / Shop", str(invoice.get("vendorName") or "Unidentified"), "Invoice Number", str(invoice.get("invoiceNumber") or "Missing")],
        ["Invoice Date", str(invoice.get("invoiceDate") or "Missing"), "Due Date", str(invoice.get("dueDate") or "Not specified")],
        ["Category", str(invoice.get("category") or "Other"), "Payment Method", str(invoice.get("paymentMethod") or "Not specified")],
        ["Vendor GSTIN", str(invoice.get("gstin") or "Missing"), "Status", str(invoice.get("status") or "pending_review").upper()],
        ["Source File", str(invoice.get("fileName") or ""), "Extraction", str(invoice.get("extractionSource") or "manual")],
    ]
    meta_table = Table(meta_rows, colWidths=[34 * mm, 56 * mm, 34 * mm, 54 * mm])
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F1F5F9")),
                ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#F1F5F9")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(meta_table)
    elements.append(Spacer(1, 12))

    elements.append(Paragraph("Line Items", styles["Heading3"]))
    line_items = invoice.get("lineItems") or []
    item_rows = [["Description", "Qty", "Unit Price", "Amount"]]
    if line_items:
        for item in line_items:
            item_rows.append(
                [
                    str(item.get("description") or ""),
                    str(item.get("qty", 1)),
                    _inr(item.get("unitPrice", 0)),
                    _inr(item.get("amount", 0)),
                ]
            )
    else:
        item_rows.append(["No itemized lines recorded", "-", "-", "-"])

    items_table = Table(item_rows, colWidths=[96 * mm, 20 * mm, 31 * mm, 31 * mm])
    items_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#131921")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(items_table)
    elements.append(Spacer(1, 12))

    totals_rows = [
        ["Subtotal", _inr(invoice.get("subtotal"))],
        [f"GST ({invoice.get('gstRate', 0)}%)", _inr(invoice.get("gstAmount"))],
        ["Discount", _inr(invoice.get("discount", 0))],
        ["Total Payable", _inr(invoice.get("totalAmount"))],
    ]
    totals_table = Table(totals_rows, colWidths=[128 * mm, 50 * mm])
    totals_table.setStyle(
        TableStyle(
            [
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#FEF3C7")),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(totals_table)
    elements.append(Spacer(1, 12))

    summary = invoice.get("structuredSummary")
    if isinstance(summary, dict):
        elements.append(Paragraph("AI & Validation Summary", styles["Heading3"]))
        for label, key in [
            ("Validation Observations", "validationObservations"),
            ("Missing Information", "missingInformation"),
            ("Potential Discrepancies", "potentialDiscrepancies"),
            ("Recommended Action", "recommendedAction"),
        ]:
            elements.append(Paragraph(f"<b>{label}:</b> {summary.get(key, '')}", styles["Normal"]))
            elements.append(Spacer(1, 4))
    elif invoice.get("aiSummary"):
        elements.append(Paragraph("Notes", styles["Heading3"]))
        elements.append(Paragraph(str(invoice["aiSummary"]), styles["Normal"]))

    doc.build(elements)
    return buf.getvalue()


def generate_combined_report_pdf(
    invoices: list[dict[str, Any]],
    user: dict[str, str],
    *,
    title: str = "Combined Expense & GST Report",
) -> bytes:
    """Generate a landscape combined expense report PDF from DB records."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
    )
    styles = getSampleStyleSheet()
    elements: list[Any] = []

    total_sub = sum((to_decimal(i.get("subtotal")) for i in invoices), Decimal("0.00"))
    total_gst = sum((to_decimal(i.get("gstAmount")) for i in invoices), Decimal("0.00"))
    total_amt = sum((to_decimal(i.get("totalAmount")) for i in invoices), Decimal("0.00"))

    elements.append(Paragraph(f"InvoicePilot — {title}", styles["Title"]))
    elements.append(
        Paragraph(
            f"User: {user.get('displayName', '')} ({user.get('email', '')}) | Records: {len(invoices)} | "
            f"Subtotal: {_inr(total_sub)} | GST: {_inr(total_gst)} | Total: {_inr(total_amt)}",
            styles["Normal"],
        )
    )
    elements.append(Spacer(1, 10))

    rows = [["Invoice #", "Vendor", "Date", "Category", "Payment", "Subtotal", "GST", "Total", "Status"]]
    for inv in invoices:
        rows.append(
            [
                str(inv.get("invoiceNumber") or "Missing")[:20],
                str(inv.get("vendorName") or inv.get("fileName") or "")[:30],
                str(inv.get("invoiceDate") or "Missing"),
                str(inv.get("category") or "Other"),
                str(inv.get("paymentMethod") or "-"),
                _inr(inv.get("subtotal")),
                _inr(inv.get("gstAmount")),
                _inr(inv.get("totalAmount")),
                str(inv.get("status") or "pending_review"),
            ]
        )
    if len(rows) == 1:
        rows.append(["-", "No matching receipts found", "-", "-", "-", "-", "-", "-", "-"])

    table = Table(rows, repeatRows=1, colWidths=[28 * mm, 52 * mm, 24 * mm, 28 * mm, 24 * mm, 28 * mm, 25 * mm, 29 * mm, 28 * mm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#131921")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ALIGN", (5, 1), (7, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(table)
    doc.build(elements)
    return buf.getvalue()


def generate_monthly_summary_pdf(invoices: list[dict[str, Any]], user: dict[str, str]) -> bytes:
    """Generate a monthly financial summary PDF with category & monthly tables."""
    analytics = compute_user_analytics(invoices)
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=16 * mm, bottomMargin=16 * mm)
    styles = getSampleStyleSheet()
    elements: list[Any] = []

    elements.append(Paragraph("InvoicePilot — Monthly Financial Summary", styles["Title"]))
    elements.append(
        Paragraph(
            f"Prepared for {user.get('displayName', '')} ({user.get('email', '')}) on {datetime.now(timezone.utc).strftime('%Y-%m-%d')}",
            styles["Normal"],
        )
    )
    elements.append(Spacer(1, 10))

    kpi_rows = [
        ["Metric", "Value", "Metric", "Value"],
        ["Total Uploaded Receipts", str(analytics["totalReceipts"]), "Total Expenses", _inr(analytics["totalExpenses"])],
        [f"Current Month ({analytics['currentMonth']})", _inr(analytics["monthlyExpenses"]), f"Previous Month ({analytics['previousMonth']})", _inr(analytics["previousMonthExpenses"])],
        ["Paid / Approved Amount", _inr(analytics["paidAmount"]), "Pending Amount", _inr(analytics["pendingAmount"])],
        ["Total GST", _inr(analytics["totalGst"]), "Eligible Input GST", _inr(analytics["eligibleInputGst"])],
    ]
    kpi_table = Table(kpi_rows, colWidths=[48 * mm, 41 * mm, 48 * mm, 41 * mm])
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#232F3E")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(kpi_table)
    elements.append(Spacer(1, 14))

    elements.append(Paragraph("Monthly Spending Breakdown", styles["Heading3"]))
    month_rows = [["Month", "Receipts", "Subtotal", "GST", "Total Spend"]]
    for m in analytics["monthlySeries"]:
        month_rows.append([m["month"], str(m["count"]), _inr(m["subtotal"]), _inr(m["gst"]), _inr(m["total"])])
    month_table = Table(month_rows, colWidths=[45 * mm, 25 * mm, 36 * mm, 34 * mm, 38 * mm])
    month_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#131921")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(month_table)
    elements.append(Spacer(1, 14))

    elements.append(Paragraph("Category-Wise Expenses", styles["Heading3"]))
    cat_rows = [["Category", "Receipts", "GST", "Total Spend", "Share %"]]
    for c in analytics["categoryBreakdown"]:
        cat_rows.append([c["category"], str(c["count"]), _inr(c["gst"]), _inr(c["total"]), f"{c['sharePercent']}%"])
    if len(cat_rows) == 1:
        cat_rows.append(["No data", "0", _inr(0), _inr(0), "0%"])
    cat_table = Table(cat_rows, colWidths=[56 * mm, 24 * mm, 34 * mm, 40 * mm, 24 * mm])
    cat_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#131921")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(cat_table)

    doc.build(elements)
    return buf.getvalue()


def generate_excel_report(invoices: list[dict[str, Any]]) -> bytes:
    """Generate a multi-sheet .xlsx workbook (Invoices, Line Items, Categories, Monthly Summary)."""
    wb = Workbook()
    header_fill = PatternFill(start_color="131921", end_color="131921", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF")

    def style_header(ws: Any) -> None:
        for cell in ws[1]:
            cell.fill = header_fill
            cell.font = header_font

    ws_inv = wb.active
    ws_inv.title = "Invoices"
    ws_inv.append(
        [
            "Invoice Number",
            "Vendor Name",
            "Vendor GSTIN",
            "Invoice Date",
            "Due Date",
            "Payment Method",
            "Category",
            "Subtotal (INR)",
            "GST Rate (%)",
            "GST Amount (INR)",
            "Discount (INR)",
            "Total Amount (INR)",
            "Status",
            "Human Confirmed",
            "File Name",
        ]
    )
    style_header(ws_inv)
    for inv in invoices:
        ws_inv.append(
            [
                inv.get("invoiceNumber") or "",
                inv.get("vendorName") or "",
                inv.get("gstin") or "",
                inv.get("invoiceDate") or "",
                inv.get("dueDate") or "",
                inv.get("paymentMethod") or "",
                inv.get("category") or "Other",
                to_float(to_decimal(inv.get("subtotal"))),
                to_float(to_decimal(inv.get("gstRate"))),
                to_float(to_decimal(inv.get("gstAmount"))),
                to_float(to_decimal(inv.get("discount"))),
                to_float(to_decimal(inv.get("totalAmount"))),
                inv.get("status") or "pending_review",
                "Yes" if inv.get("confirmedByUser") else "No",
                inv.get("fileName") or "",
            ]
        )

    ws_items = wb.create_sheet("Line Items")
    ws_items.append(["Invoice Number", "Vendor Name", "Item Description", "Qty", "Unit Price (INR)", "Amount (INR)"])
    style_header(ws_items)
    for inv in invoices:
        for item in inv.get("lineItems") or []:
            ws_items.append(
                [
                    inv.get("invoiceNumber") or inv.get("id"),
                    inv.get("vendorName") or "",
                    item.get("description") or "",
                    to_float(to_decimal(item.get("qty"), Decimal("1.00"))),
                    to_float(to_decimal(item.get("unitPrice"))),
                    to_float(to_decimal(item.get("amount"))),
                ]
            )

    analytics = compute_user_analytics(invoices)
    ws_cat = wb.create_sheet("Category Summary")
    ws_cat.append(["Category", "Receipt Count", "Subtotal (INR)", "GST (INR)", "Total Spend (INR)", "Share (%)"])
    style_header(ws_cat)
    for cat in analytics["categoryBreakdown"]:
        ws_cat.append([cat["category"], cat["count"], cat["subtotal"], cat["gst"], cat["total"], cat["sharePercent"]])

    ws_month = wb.create_sheet("Monthly Summary")
    ws_month.append(["Month Key", "Month", "Receipt Count", "Subtotal (INR)", "GST (INR)", "Total Spend (INR)"])
    style_header(ws_month)
    for m in analytics["monthlySeries"]:
        ws_month.append([m["monthKey"], m["month"], m["count"], m["subtotal"], m["gst"], m["total"]])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
