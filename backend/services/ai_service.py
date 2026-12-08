"""Unified AI provider service supporting Google Gemini and Groq."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any

from google import genai
from google.genai import types as genai_types
from groq import Groq

logger = logging.getLogger("finsight.ai")

SUPPORTED_PROVIDERS = ("gemini", "groq")
DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"
AI_TIMEOUT_SECONDS = float(os.getenv("AI_TIMEOUT_SECONDS") or 45.0)

DEFAULT_SYSTEM_INSTRUCTION = (
    "You are the InvoicePilot AI Financial Assistant. Assist users with invoice "
    "understanding, extraction assistance, GST explanations, and concise financial "
    "summaries. Never claim to independently approve, authorize, or execute "
    "payments; deterministic Python Decimal checks and human review are always required."
)

_PLACEHOLDER_KEYS = {
    "",
    "your_gemini_api_key_here",
    "your_groq_api_key_here",
    "changeme",
}


class AIServiceError(Exception):
    """Base error raised by the InvoicePilot AI service."""

    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class AIConfigurationError(AIServiceError):
    """Raised when provider configuration or API key is missing or invalid."""

    def __init__(self, message: str, status_code: int = 503) -> None:
        super().__init__(message, status_code=status_code)


class AIProviderError(AIServiceError):
    """Raised when an upstream AI provider SDK call fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message, status_code=status_code)


def _clean_api_key(raw_value: str | None) -> str | None:
    """Return a non-placeholder API key or None."""
    if not raw_value:
        return None
    cleaned = raw_value.strip()
    if cleaned.lower() in _PLACEHOLDER_KEYS:
        return None
    return cleaned


def _get_provider_settings(provider: str) -> dict[str, Any]:
    """Read environment settings for a specific AI provider without exposing secrets."""
    if provider == "gemini":
        api_key = _clean_api_key(os.getenv("GEMINI_API_KEY"))
        model = (os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL
        return {
            "name": "gemini",
            "label": "Google Gemini",
            "model": model,
            "env_key": "GEMINI_API_KEY",
            "api_key": api_key,
            "configured": api_key is not None,
        }

    if provider == "groq":
        api_key = _clean_api_key(os.getenv("GROQ_API_KEY"))
        model = (os.getenv("GROQ_MODEL") or DEFAULT_GROQ_MODEL).strip() or DEFAULT_GROQ_MODEL
        return {
            "name": "groq",
            "label": "Groq",
            "model": model,
            "env_key": "GROQ_API_KEY",
            "api_key": api_key,
            "configured": api_key is not None,
        }

    raise AIConfigurationError(
        f"Unsupported AI provider '{provider}'. Supported providers: {', '.join(SUPPORTED_PROVIDERS)}.",
        status_code=400,
    )


def get_configured_provider() -> str:
    """Return the normalized AI_PROVIDER value from environment variables."""
    return (os.getenv("AI_PROVIDER") or "gemini").strip().lower()


def get_providers_status() -> dict[str, Any]:
    """Return configured AI providers and availability without exposing API keys."""
    active_provider = get_configured_provider()
    active_valid = active_provider in SUPPORTED_PROVIDERS

    providers = []
    for name in SUPPORTED_PROVIDERS:
        settings = _get_provider_settings(name)
        providers.append(
            {
                "name": settings["name"],
                "label": settings["label"],
                "model": settings["model"],
                "configured": settings["configured"],
                "active": active_valid and name == active_provider,
            }
        )

    return {
        "active_provider": active_provider,
        "active_provider_valid": active_valid,
        "providers": providers,
    }


def _redact_secret(text: str, api_key: str | None) -> str:
    """Ensure API key material is never echoed in error logs or responses."""
    if api_key and api_key in text:
        return text.replace(api_key, "[REDACTED]")
    return text


def _generate_with_gemini(
    prompt: str,
    model: str,
    api_key: str,
    system_prompt: str | None = None,
) -> str:
    """Generate text using the official Google Gen AI SDK."""
    effective_system = (system_prompt or DEFAULT_SYSTEM_INSTRUCTION).strip()
    try:
        client = genai.Client(
            api_key=api_key,
            http_options=genai_types.HttpOptions(timeout=int(AI_TIMEOUT_SECONDS * 1000)),
        )
        config = (
            genai_types.GenerateContentConfig(system_instruction=effective_system)
            if effective_system
            else None
        )
        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=config,
        )
        text = (getattr(response, "text", None) or "").strip()
        if not text:
            raise AIProviderError("Gemini returned an empty response.")
        return text
    except AIProviderError:
        raise
    except Exception as exc:
        safe_detail = _redact_secret(str(exc), api_key)
        logger.warning("Gemini request failed (%s): %s", type(exc).__name__, safe_detail)
        raise AIProviderError(
            f"Gemini provider error ({type(exc).__name__}). Verify GEMINI_API_KEY, model '{model}', and network connectivity."
        ) from exc


def _generate_with_groq(
    prompt: str,
    model: str,
    api_key: str,
    system_prompt: str | None = None,
) -> str:
    """Generate text using the official Groq Python SDK."""
    effective_system = (system_prompt or DEFAULT_SYSTEM_INSTRUCTION).strip()
    messages = []
    if effective_system:
        messages.append({"role": "system", "content": effective_system})
    messages.append({"role": "user", "content": prompt})

    try:
        client = Groq(api_key=api_key, timeout=AI_TIMEOUT_SECONDS)
        completion = client.chat.completions.create(
            model=model,
            messages=messages,
        )
        choices = getattr(completion, "choices", None) or []
        content = getattr(choices[0].message, "content", None) if choices else None
        text = (content or "").strip()
        if not text:
            raise AIProviderError("Groq returned an empty response.")
        return text
    except AIProviderError:
        raise
    except Exception as exc:
        safe_detail = _redact_secret(str(exc), api_key)
        logger.warning("Groq request failed (%s): %s", type(exc).__name__, safe_detail)
        raise AIProviderError(
            f"Groq provider error ({type(exc).__name__}). Verify GROQ_API_KEY, model '{model}', and network connectivity."
        ) from exc


def generate_ai_response(
    prompt: str,
    provider: str | None = None,
    system_prompt: str | None = None,
) -> dict[str, str]:
    """Generate an AI response using the configured or explicitly requested provider."""
    cleaned_prompt = (prompt or "").strip()
    if not cleaned_prompt:
        raise AIConfigurationError("Prompt must not be empty.", status_code=422)

    selected_provider = (provider or get_configured_provider()).strip().lower()
    if selected_provider not in SUPPORTED_PROVIDERS:
        raise AIConfigurationError(
            f"Unsupported AI_PROVIDER '{selected_provider}'. Choose one of: {', '.join(SUPPORTED_PROVIDERS)}.",
            status_code=400,
        )

    settings = _get_provider_settings(selected_provider)
    if not settings["configured"] or not settings["api_key"]:
        raise AIConfigurationError(
            f"{settings['env_key']} is not configured for provider '{selected_provider}'. Set it in backend/.env.",
            status_code=503,
        )

    if selected_provider == "gemini":
        text = _generate_with_gemini(
            prompt=cleaned_prompt,
            model=settings["model"],
            api_key=settings["api_key"],
            system_prompt=system_prompt,
        )
    else:
        text = _generate_with_groq(
            prompt=cleaned_prompt,
            model=settings["model"],
            api_key=settings["api_key"],
            system_prompt=system_prompt,
        )

    return {
        "provider": selected_provider,
        "model": settings["model"],
        "response": text,
    }


def generate_ai_from_document(
    *,
    prompt: str,
    file_bytes: bytes,
    mime_type: str,
    provider: str | None = None,
    system_prompt: str | None = None,
) -> dict[str, str]:
    """Send multimodal document bytes (PDF/image) to Gemini, or fallback to text-only prompt."""
    selected_provider = (provider or get_configured_provider()).strip().lower()
    if selected_provider != "gemini":
        return generate_ai_response(prompt=prompt, provider=selected_provider, system_prompt=system_prompt)

    settings = _get_provider_settings("gemini")
    if not settings["configured"] or not settings["api_key"]:
        raise AIConfigurationError(
            "GEMINI_API_KEY is not configured for provider 'gemini'. Set it in backend/.env.",
            status_code=503,
        )

    effective_system = (system_prompt or DEFAULT_SYSTEM_INSTRUCTION).strip()
    try:
        client = genai.Client(
            api_key=settings["api_key"],
            http_options=genai_types.HttpOptions(timeout=int(AI_TIMEOUT_SECONDS * 1000)),
        )
        config = (
            genai_types.GenerateContentConfig(
                system_instruction=effective_system,
                response_mime_type="application/json",
            )
            if effective_system
            else genai_types.GenerateContentConfig(response_mime_type="application/json")
        )
        parts = [
            genai_types.Part.from_bytes(data=file_bytes, mime_type=mime_type),
            prompt,
        ]
        response = client.models.generate_content(
            model=settings["model"],
            contents=parts,
            config=config,
        )
        text = (getattr(response, "text", None) or "").strip()
        if not text:
            raise AIProviderError("Gemini returned an empty response.")
        return {
            "provider": "gemini",
            "model": settings["model"],
            "response": text,
        }
    except AIProviderError:
        raise
    except Exception as exc:
        safe_detail = _redact_secret(str(exc), settings["api_key"])
        logger.warning("Gemini multimodal request failed (%s): %s", type(exc).__name__, safe_detail)
        raise AIProviderError(
            f"Gemini provider error ({type(exc).__name__}). Verify GEMINI_API_KEY, model '{settings['model']}', and network connectivity."
        ) from exc


def _upsert_env_vars(env_path: Path, updates: dict[str, str]) -> None:
    """Safely update or append key=value pairs in backend/.env without deleting other lines."""
    if env_path.exists():
        lines = env_path.read_text(encoding="utf-8").splitlines()
    else:
        example_path = env_path.with_name(".env.example")
        lines = example_path.read_text(encoding="utf-8").splitlines() if example_path.exists() else []

    remaining = dict(updates)
    new_lines: list[str] = []
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in line:
            new_lines.append(line)
            continue
        key, _ = line.split("=", 1)
        key_clean = key.strip()
        if key_clean in remaining:
            new_lines.append(f"{key_clean}={remaining.pop(key_clean)}")
        else:
            new_lines.append(line)

    for key_clean, val in remaining.items():
        new_lines.append(f"{key_clean}={val}")

    env_path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")


def save_ai_keys_to_env(
    *,
    gemini_api_key: str | None = None,
    groq_api_key: str | None = None,
    active_provider: str | None = None,
    env_path: Path | None = None,
) -> dict[str, Any]:
    """Persist AI API keys to backend/.env and update os.environ immediately without exposing secrets."""
    target_env = env_path or (Path(__file__).resolve().parents[1] / ".env")
    updates: dict[str, str] = {}

    if gemini_api_key:
        cleaned_gemini = _clean_api_key(gemini_api_key)
        if not cleaned_gemini:
            raise AIConfigurationError("Enter a valid Gemini API key.", status_code=422)
        updates["GEMINI_API_KEY"] = cleaned_gemini
        os.environ["GEMINI_API_KEY"] = cleaned_gemini

    if groq_api_key:
        cleaned_groq = _clean_api_key(groq_api_key)
        if not cleaned_groq:
            raise AIConfigurationError("Enter a valid Groq API key.", status_code=422)
        updates["GROQ_API_KEY"] = cleaned_groq
        os.environ["GROQ_API_KEY"] = cleaned_groq

    if active_provider:
        normalized = active_provider.strip().lower()
        if normalized not in SUPPORTED_PROVIDERS:
            raise AIConfigurationError("Unsupported AI provider.", status_code=422)
        updates["AI_PROVIDER"] = normalized
        os.environ["AI_PROVIDER"] = normalized

    if updates:
        _upsert_env_vars(target_env, updates)

    return get_providers_status()


def test_ai_provider_connection(provider: str) -> dict[str, Any]:
    """Verify the configured API key works with a minimal provider request."""
    res = generate_ai_response(
        prompt="Reply with exactly: OK",
        provider=provider,
        system_prompt="You are a health check responder. Reply with OK.",
    )
    return {
        "ok": True,
        "provider": res["provider"],
        "model": res["model"],
        "detail": f"Connected successfully to {res['provider']} ({res['model']}).",
    }
