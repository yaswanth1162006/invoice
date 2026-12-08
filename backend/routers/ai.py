"""AI provider status and general AI generation routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from routers.dependencies import get_current_user
from schemas import AIGenerateRequest
from services.ai_service import (
    AIServiceError,
    generate_ai_response,
    get_providers_status,
)

router = APIRouter(prefix="/api/ai", tags=["AI Providers"])


@router.get("/providers")
async def list_ai_providers() -> dict:
    return get_providers_status()


@router.post("/generate")
async def generate_ai(
    request: AIGenerateRequest,
    user: dict[str, str] = Depends(get_current_user),
) -> dict:
    try:
        result = generate_ai_response(
            prompt=request.prompt,
            provider=request.provider,
            system_prompt=request.system_prompt,
        )
        return {
            "status": "ok",
            "user_id": user["id"],
            **result,
        }
    except AIServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
