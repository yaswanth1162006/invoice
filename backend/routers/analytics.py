"""Analytics endpoints backed by Python Decimal calculations on SQLite records."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from routers.dependencies import get_current_user
from services.analytics_service import compute_user_analytics
from services.database import list_invoices

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@router.get("/summary")
async def analytics_summary(user: dict[str, str] = Depends(get_current_user)) -> dict[str, object]:
    invoices = list_invoices(user["id"])
    return compute_user_analytics(invoices)
