"""Pydantic request/response schemas and shared constants for InvoicePilot."""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

EXPENSE_CATEGORIES: tuple[str, ...] = (
    "Food",
    "Shopping",
    "Travel",
    "Medical",
    "Office expenses",
    "Utilities",
    "Education",
    "Other",
)

INVOICE_STATUSES: tuple[str, ...] = (
    "pending_review",
    "approved",
    "discrepancy",
    "duplicate",
    "rejected",
)


class SignupRequest(BaseModel):
    display_name: str = Field(..., min_length=1, max_length=100)
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=8, max_length=256)

    @field_validator("display_name", "email")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", cleaned):
            raise ValueError("Enter a valid email address.")
        return cleaned


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=1, max_length=256)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", cleaned):
            raise ValueError("Enter a valid email address.")
        return cleaned


class AIGenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=12000)
    provider: Literal["gemini", "groq"] | None = None
    system_prompt: str | None = Field(default=None, max_length=4000)

    @field_validator("prompt")
    @classmethod
    def validate_prompt_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Prompt must not be blank.")
        return cleaned


class ReviewDecisionRequest(BaseModel):
    status: Literal["approved", "rejected", "pending_review"]
    notes: str | None = Field(default=None, max_length=1000)


class AssistantQueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000)
    provider: Literal["gemini", "groq"] | None = None
    context: dict[str, Any] = Field(default_factory=dict)

    @field_validator("query")
    @classmethod
    def validate_query_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Query must not be blank.")
        return cleaned


class UserSettingsUpdate(BaseModel):
    defaultCurrency: Literal["INR", "USD"] = "INR"
    defaultGstRate: float = Field(default=18.0, ge=0, le=100)
    roundingTolerance: float = Field(default=1.0, ge=0, le=100)
    requireGstin: bool = True
    duplicateCheck: bool = True
    emailAlerts: bool = True
    preferredAiProvider: Literal["gemini", "groq"] = "gemini"


class SummaryRequest(BaseModel):
    provider: Literal["gemini", "groq"] | None = None


class AIKeyConfigRequest(BaseModel):
    geminiApiKey: str | None = Field(default=None, max_length=512)
    groqApiKey: str | None = Field(default=None, max_length=512)
    activeProvider: Literal["gemini", "groq"] | None = None

    @field_validator("geminiApiKey", "groqApiKey")
    @classmethod
    def validate_api_key_safe(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if any(ch in cleaned for ch in ("\r", "\n", "\0")):
            raise ValueError("API key cannot contain newline characters.")
        return cleaned


class AITestRequest(BaseModel):
    provider: Literal["gemini", "groq"] = "gemini"
