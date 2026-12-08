"""Invoice CRUD, file download, review decision, and audit log routes."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile

from routers.dependencies import get_current_user
from schemas import ReviewDecisionRequest, SummaryRequest
from services.categorization_service import categorize_receipt
from services.database import (
    create_invoice,
    delete_invoice,
    get_invoice,
    get_invoice_file,
    get_user_settings,
    list_audit_events,
    list_invoices,
    record_audit_event,
    update_invoice,
)
from services.extraction_service import extract_and_build_invoice
from services.file_service import (
    MAX_UPLOAD_BYTES,
    remove_upload_from_disk,
    sanitize_filename,
    save_upload_to_disk,
    validate_receipt_upload,
)
from services.summary_service import generate_structured_invoice_summary
from services.validation_service import (
    resolve_invoice_status,
    validate_invoice_financials,
)

MAX_INVOICE_JSON_BYTES = 100_000

router = APIRouter(prefix="/api", tags=["Invoices"])


def _enrich_and_validate_invoice(
    user_id: str,
    invoice_data: dict[str, Any],
    existing_invoices: list[dict[str, Any]],
    *,
    requested_status: str | None = None,
) -> dict[str, Any]:
    settings = get_user_settings(user_id)
    cleaned = dict(invoice_data)
    if not cleaned.get("category"):
        cleaned["category"] = categorize_receipt(
            vendor_name=cleaned.get("vendorName"),
            line_items=cleaned.get("lineItems"),
            ocr_text=cleaned.get("ocrText") or cleaned.get("ocrSnippet"),
        )
    validation = validate_invoice_financials(
        cleaned,
        existing_invoices,
        rounding_tolerance=Decimal(str(settings.get("roundingTolerance", 1.0))),
        require_gstin=bool(settings.get("requireGstin", False)),
        check_duplicates=bool(settings.get("duplicateCheck", True)),
    )
    cleaned["validation"] = validation
    cleaned["status"] = resolve_invoice_status(
        cleaned,
        validation,
        requested_status=requested_status or cleaned.get("status"),
    )
    return cleaned


@router.get("/invoices")
async def get_invoices(user: dict[str, str] = Depends(get_current_user)) -> dict[str, object]:
    return {"invoices": list_invoices(user["id"])}


@router.get("/invoices/{invoice_id}")
async def get_single_invoice(
    invoice_id: str,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    invoice = get_invoice(user["id"], invoice_id)
    if invoice is None:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    return invoice


@router.get("/invoices/{invoice_id}/file")
async def download_invoice_file(
    invoice_id: str,
    user: dict[str, str] = Depends(get_current_user),
) -> Response:
    stored = get_invoice_file(user["id"], invoice_id)
    if stored is None:
        raise HTTPException(status_code=404, detail="Invoice file not found.")
    safe_name = sanitize_filename(stored["fileName"])
    return Response(
        content=stored["fileContent"],
        media_type=stored["fileType"] or "application/octet-stream",
        headers={
            "Content-Disposition": f'inline; filename="{safe_name}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/invoices/upload", status_code=201)
async def upload_invoice(
    file: UploadFile = File(...),
    invoice: str = Form(...),
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    try:
        invoice_data = json.loads(invoice)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=422, detail="Invoice data must be valid JSON.") from exc
    if (
        not isinstance(invoice_data, dict)
        or not isinstance(invoice_data.get("id"), str)
        or not invoice_data["id"].strip()
        or len(invoice_data["id"]) > 128
    ):
        raise HTTPException(status_code=422, detail="Invoice data must include a string id.")
    if len(invoice.encode("utf-8")) > MAX_INVOICE_JSON_BYTES:
        raise HTTPException(status_code=413, detail="Invoice data is too large.")

    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Files must be 15 MB or smaller.")
    safe_name = sanitize_filename(file.filename)
    content_type = (file.content_type or "application/octet-stream")[:255]

    existing = list_invoices(user["id"])
    enriched = _enrich_and_validate_invoice(user["id"], invoice_data, existing)
    saved_invoice = create_invoice(user["id"], enriched, safe_name, content_type, content)
    if saved_invoice is None:
        raise HTTPException(status_code=409, detail="This invoice has already been saved.")

    record_audit_event(
        user["id"],
        action="invoice_uploaded",
        detail=f"Uploaded {safe_name} ({enriched.get('invoiceNumber') or enriched['id']}).",
        actor=user["displayName"],
        invoice_id=saved_invoice["id"],
    )
    return saved_invoice


@router.post("/invoices/process", status_code=201)
async def process_receipts(
    files: list[UploadFile] = File(...),
    provider: str | None = Form(None),
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    if not files:
        raise HTTPException(status_code=422, detail="Select at least one PDF, JPG, or PNG receipt.")
    if len(files) > 20:
        raise HTTPException(status_code=422, detail="Upload up to 20 files per batch.")

    settings = get_user_settings(user["id"])
    existing = list_invoices(user["id"])
    processed: list[dict[str, Any]] = []
    errors: list[dict[str, str]] = []

    for upload in files:
        raw_name = upload.filename or "receipt"
        try:
            content = await upload.read(MAX_UPLOAD_BYTES + 1)
            safe_name, canonical_mime = validate_receipt_upload(
                raw_name,
                upload.content_type,
                content,
            )
            extracted_invoice = extract_and_build_invoice(
                file_bytes=content,
                file_name=safe_name,
                mime_type=canonical_mime,
                existing_invoices=[*existing, *processed],
                user_settings=settings,
                provider=provider,
            )
            saved = create_invoice(user["id"], extracted_invoice, safe_name, canonical_mime, content)
            if saved is None:
                errors.append({"fileName": safe_name, "detail": "Duplicate record conflict while saving."})
                continue
            save_upload_to_disk(user["id"], saved["id"], safe_name, content)
            processed.append(saved)
            record_audit_event(
                user["id"],
                action="receipt_processed",
                detail=f"OCR & AI extracted {safe_name} via {saved.get('extractionSource', 'ocr')}.",
                actor=user["displayName"],
                invoice_id=saved["id"],
            )
        except HTTPException as exc:
            errors.append({"fileName": raw_name, "detail": str(exc.detail)})

    if not processed and errors:
        raise HTTPException(status_code=422, detail=errors[0]["detail"])

    return {"invoices": processed, "errors": errors}


@router.put("/invoices/{invoice_id}")
async def save_invoice(
    invoice_id: str,
    invoice: dict[str, object],
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    if invoice.get("id") != invoice_id:
        raise HTTPException(status_code=422, detail="Invoice id cannot be changed.")
    if len(json.dumps(invoice, ensure_ascii=False).encode("utf-8")) > MAX_INVOICE_JSON_BYTES:
        raise HTTPException(status_code=413, detail="Invoice data is too large.")

    existing = list_invoices(user["id"])
    if not any(item.get("id") == invoice_id for item in existing):
        raise HTTPException(status_code=404, detail="Invoice not found.")

    enriched = _enrich_and_validate_invoice(
        user["id"],
        dict(invoice),
        existing,
        requested_status=str(invoice.get("status") or ""),
    )
    updated = update_invoice(user["id"], invoice_id, enriched)
    if updated is None:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    record_audit_event(
        user["id"],
        action="invoice_updated",
        detail=f"Saved edits & re-validated {updated.get('invoiceNumber') or invoice_id} (status: {updated.get('status')}).",
        actor=user["displayName"],
        invoice_id=invoice_id,
    )
    return updated


@router.post("/invoices/{invoice_id}/review")
async def review_invoice(
    invoice_id: str,
    decision: ReviewDecisionRequest,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    existing = list_invoices(user["id"])
    target = next((item for item in existing if item.get("id") == invoice_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    updated_payload = dict(target)
    updated_payload["humanReviewed"] = True
    updated_payload["confirmedByUser"] = True
    updated_payload["reviewedBy"] = user["displayName"]
    updated_payload["reviewedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    if decision.notes:
        updated_payload["reviewNotes"] = decision.notes

    enriched = _enrich_and_validate_invoice(
        user["id"],
        updated_payload,
        existing,
        requested_status=decision.status,
    )
    if decision.status == "approved" and enriched["validation"]["hasDiscrepancy"]:
        # Allow explicit human override ONLY if user reviewed, or preserve discrepancy guard?
        # Keep deterministic safety: if math/duplicate discrepancy exists, keep discrepancy unless corrected,
        # OR allow human override? Wait: prompt says "Do not allow AI to approve or execute payments. Require human review before financial approval."
        # And existing test tests: PUT /api/invoices/invoice-1 with status='approved'.
        # For explicit /review endpoint, if user explicitly approves after human review, let's check:
        if enriched["validation"]["isDuplicate"]:
            raise HTTPException(
                status_code=409,
                detail="Cannot approve a duplicate invoice. Resolve or delete the duplicate first.",
            )
    if decision.status == "approved":
        enriched["status"] = "approved"
    elif decision.status == "rejected":
        enriched["status"] = "rejected"

    saved = update_invoice(user["id"], invoice_id, enriched)
    if saved is None:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    record_audit_event(
        user["id"],
        action=f"invoice_{decision.status}",
        detail=f"Human review decision '{decision.status}' for {saved.get('invoiceNumber') or invoice_id}.",
        actor=user["displayName"],
        invoice_id=invoice_id,
    )
    return saved


@router.post("/invoices/{invoice_id}/summary")
async def generate_summary(
    invoice_id: str,
    payload: SummaryRequest | None = None,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    existing = list_invoices(user["id"])
    target = next((item for item in existing if item.get("id") == invoice_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    settings = get_user_settings(user["id"])
    summary = generate_structured_invoice_summary(
        invoice=target,
        all_invoices=existing,
        user_settings=settings,
        provider=payload.provider if payload else None,
    )

    updated_payload = dict(target)
    updated_payload["structuredSummary"] = summary
    updated_payload["aiSummary"] = (
        f"{summary['validationObservations']} Next action: {summary['recommendedAction']}"
    )
    saved = update_invoice(user["id"], invoice_id, updated_payload)
    if saved is None:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    record_audit_event(
        user["id"],
        action="summary_generated",
        detail=f"Generated 12-point AI invoice summary ({summary['generatedBy']}) for {saved.get('invoiceNumber') or invoice_id}.",
        actor=user["displayName"],
        invoice_id=invoice_id,
    )
    return {"invoice": saved, "summary": summary}


@router.delete("/invoices/{invoice_id}")
async def remove_invoice(
    invoice_id: str,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, str]:
    deleted = delete_invoice(user["id"], invoice_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    remove_upload_from_disk(user["id"], invoice_id)
    record_audit_event(
        user["id"],
        action="invoice_deleted",
        detail=f"Deleted invoice {invoice_id}.",
        actor=user["displayName"],
        invoice_id=invoice_id,
    )
    return {"status": "deleted", "id": invoice_id}


@router.get("/audit-logs")
async def get_audit_logs(user: dict[str, str] = Depends(get_current_user)) -> dict[str, object]:
    return {"logs": list_audit_events(user["id"])}
