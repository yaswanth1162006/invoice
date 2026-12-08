"""User workspace settings and backend AI key configuration routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from routers.dependencies import get_current_user
from schemas import AIKeyConfigRequest, AITestRequest, UserSettingsUpdate
from services.ai_service import AIServiceError, save_ai_keys_to_env, test_ai_provider_connection
from services.database import get_user_settings, record_audit_event, save_user_settings

router = APIRouter(prefix="/api/settings", tags=["Settings"])


@router.get("")
async def read_settings(user: dict[str, str] = Depends(get_current_user)) -> dict[str, object]:
    return {"settings": get_user_settings(user["id"])}


@router.put("")
async def update_settings(
    payload: UserSettingsUpdate,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    saved = save_user_settings(user["id"], payload.model_dump())
    record_audit_event(
        user["id"],
        action="settings_updated",
        detail="Updated workspace tax and validation preferences.",
        actor=user["displayName"],
    )
    return {"settings": saved}


@router.post("/ai-keys")
async def configure_ai_keys(
    payload: AIKeyConfigRequest,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    try:
        status = save_ai_keys_to_env(
            gemini_api_key=payload.geminiApiKey,
            groq_api_key=payload.groqApiKey,
            active_provider=payload.activeProvider,
        )
    except AIServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    record_audit_event(
        user["id"],
        action="ai_keys_updated",
        detail="Updated backend AI provider configuration in backend/.env.",
        actor=user["displayName"],
    )
    return status


@router.post("/ai-keys/test")
async def test_ai_key(
    payload: AITestRequest,
    user: dict[str, str] = Depends(get_current_user),
) -> dict[str, object]:
    try:
        return test_ai_provider_connection(payload.provider)
    except AIServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
