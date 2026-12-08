"""Authentication and session routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from routers.dependencies import bearer_scheme, get_current_user
from schemas import LoginRequest, SignupRequest
from services.database import (
    create_session,
    create_user,
    delete_session,
    get_user_by_email,
    get_user_for_token,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _session_response(user: dict[str, str]) -> dict[str, object]:
    return {"token": create_session(user["id"]), "user": user}


@router.post("/signup", status_code=201)
async def signup(request: SignupRequest) -> dict[str, object]:
    display_name = request.display_name.strip()
    if not display_name:
        raise HTTPException(status_code=422, detail="Name must not be blank.")
    user = create_user(request.email, display_name, request.password)
    if user is None:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    return _session_response(user)


@router.post("/login")
async def login(request: LoginRequest) -> dict[str, object]:
    stored_user = get_user_by_email(request.email)
    if stored_user is None or not verify_password(request.password, stored_user[1]):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return _session_response(stored_user[0])


@router.get("/me")
async def current_user(user: dict[str, str] = Depends(get_current_user)) -> dict[str, object]:
    return {"user": user}


@router.post("/logout")
async def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, str]:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Sign in to continue.")
    if get_user_for_token(credentials.credentials) is None:
        raise HTTPException(status_code=401, detail="Your session has expired. Please sign in again.")
    delete_session(credentials.credentials)
    return {"status": "ok"}
