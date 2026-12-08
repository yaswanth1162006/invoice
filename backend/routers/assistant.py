"""AI Expense Assistant endpoint backed by Python Decimal calculations."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from routers.dependencies import get_current_user
from schemas import AssistantQueryRequest
from services.assistant_service import answer_expense_query
from services.database import list_invoices

router = APIRouter(prefix="/api/assistant", tags=["AI Assistant"])


@router.post("/query")
async def query_assistant(
    request: AssistantQueryRequest,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    invoices = list_invoices(user["id"])
    return answer_expense_query(
        query=request.query,
        invoices=invoices,
        provider=request.provider,
    )
