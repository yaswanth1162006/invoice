"""PDF and Excel report download routes."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from routers.dependencies import get_current_user
from services.analytics_service import compute_user_analytics
from services.database import get_invoice, list_invoices
from services.file_service import sanitize_filename
from services.report_service import (
    filter_invoices_for_report,
    generate_combined_report_pdf,
    generate_excel_report,
    generate_individual_invoice_pdf,
    generate_monthly_summary_pdf,
)

router = APIRouter(prefix="/api/reports", tags=["Reports"])


@router.get("/invoice/{invoice_id}/pdf")
async def download_individual_pdf(
    invoice_id: str,
    user: dict[str, str] = Depends(get_current_user),
) -> Response:
    invoice = get_invoice(user["id"], invoice_id)
    if invoice is None:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    pdf_bytes = generate_individual_invoice_pdf(invoice, user)
    safe_ref = sanitize_filename(invoice.get("invoiceNumber") or invoice_id)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="receipt_{safe_ref}.pdf"'},
    )


@router.get("/summary/pdf")
async def download_combined_pdf(
    status: str | None = Query(default=None),
    category: str | None = Query(default=None),
    month: str | None = Query(default=None),
    user: dict[str, str] = Depends(get_current_user),
) -> Response:
    invoices = filter_invoices_for_report(
        list_invoices(user["id"]),
        status=status,
        category=category,
        month=month,
    )
    pdf_bytes = generate_combined_report_pdf(invoices, user)
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="invoicepilot_expense_report_{stamp}.pdf"'},
    )


@router.get("/excel")
async def download_excel_report(
    status: str | None = Query(default=None),
    category: str | None = Query(default=None),
    month: str | None = Query(default=None),
    user: dict[str, str] = Depends(get_current_user),
) -> Response:
    invoices = filter_invoices_for_report(
        list_invoices(user["id"]),
        status=status,
        category=category,
        month=month,
    )
    xlsx_bytes = generate_excel_report(invoices)
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="invoicepilot_expenses_{stamp}.xlsx"'},
    )


@router.get("/monthly")
async def get_monthly_financial_summary(
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    invoices = list_invoices(user["id"])
    return compute_user_analytics(invoices)


@router.get("/monthly/pdf")
async def download_monthly_summary_pdf(
    month: str | None = Query(default=None),
    user: dict[str, str] = Depends(get_current_user),
) -> Response:
    invoices = filter_invoices_for_report(list_invoices(user["id"]), month=month)
    pdf_bytes = generate_monthly_summary_pdf(invoices, user)
    stamp = month if (month and month != "all") else datetime.now(timezone.utc).strftime("%Y-%m")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="invoicepilot_monthly_summary_{stamp}.pdf"'},
    )
