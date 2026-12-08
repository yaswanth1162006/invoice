from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timezone
import logging
import os
from typing import AsyncGenerator

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

load_dotenv()

from routers.ai import router as ai_router
from routers.analytics import router as analytics_router
from routers.assistant import router as assistant_router
from routers.auth import router as auth_router
from routers.invoices import router as invoices_router
from routers.reports import router as reports_router
from routers.settings import router as settings_router
from services.database import init_db

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("finsight.api")

APP_TITLE = "InvoicePilot – Invoice Processing API"
APP_VERSION = "0.3.0"

DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

env_origins = os.getenv("ALLOWED_ORIGINS", "")
parsed_origins = [origin.strip() for origin in env_origins.split(",") if origin.strip()]
ALLOWED_ORIGINS = list(dict.fromkeys([*DEFAULT_ORIGINS, *parsed_origins]))


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    init_db()
    logger.info("Starting %s", app.title)
    yield


app = FastAPI(
    title=APP_TITLE,
    version=APP_VERSION,
    description="Backend API for InvoicePilot – Generative AI-Based Intelligent Invoice Processing & Financial Reasoning Platform.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "status": "error",
            "status_code": exc.status_code,
            "detail": exc.detail,
            "path": request.url.path,
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s: %s", request.url.path, exc)
    return JSONResponse(
        status_code=500,
        content={
            "status": "error",
            "status_code": 500,
            "detail": "Internal server error",
            "path": request.url.path,
        },
    )


@app.get("/")
async def root() -> dict:
    return {
        "service": APP_TITLE,
        "status": "running",
        "version": APP_VERSION,
        "docs_url": "/docs",
        "health_url": "/api/health",
    }


@app.get("/api/health")
async def health_check() -> dict:
    return {
        "status": "ok",
        "service": APP_TITLE,
        "version": APP_VERSION,
        "environment": os.getenv("APP_ENV", "development"),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


app.include_router(auth_router)
app.include_router(invoices_router)
app.include_router(analytics_router)
app.include_router(assistant_router)
app.include_router(reports_router)
app.include_router(ai_router)
app.include_router(settings_router)
