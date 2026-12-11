"""Minimal Google Gemini REST client (generateContent + function calling) over httpx.

No SDK: ``POST {API_BASE}/models/{model}:generateContent`` with header ``x-goog-api-key``.
Fully testable: pass an ``httpx`` transport (e.g. ``httpx.MockTransport``) or set one
module-wide with :func:`set_transport`.

Env:
- ``GEMINI_API_KEY`` (required; missing -> assistant answers 503 ``ai_unavailable``)
- ``GEMINI_MODEL`` (optional; default :data:`DEFAULT_MODEL`)
- ``GEMINI_TIMEOUT`` (optional seconds per request; default 20)
"""

from __future__ import annotations

import logging
import os
from typing import Any, Optional

import httpx

log = logging.getLogger("moneytrack.gemini")

API_BASE = "https://generativelanguage.googleapis.com/v1beta"
# Google's recommended fast, cost-effective stable model (Dec 2026). Override with GEMINI_MODEL.
DEFAULT_MODEL = "gemini-3.5-flash-lite"
DEFAULT_TIMEOUT = 20.0

_transport: Optional[httpx.BaseTransport] = None


class GeminiError(Exception):
    """The model could not be reached or returned something unusable."""


def set_transport(transport: Optional[httpx.BaseTransport]) -> None:
    """Install (or clear with None) a transport used by every client created afterwards. Tests use this."""
    global _transport
    _transport = transport


def _env(name: str) -> str:
    return os.getenv(name, "").strip()


def configured() -> bool:
    return bool(_env("GEMINI_API_KEY"))


def model_name() -> str:
    return _env("GEMINI_MODEL") or DEFAULT_MODEL


class GeminiClient:
    def __init__(self, api_key: str, model: str, transport: Optional[httpx.BaseTransport] = None,
                 timeout: float = DEFAULT_TIMEOUT):
        self.api_key = api_key
        self.model = model
        self.transport = transport
        self.timeout = timeout

    @property
    def url(self) -> str:
        return f"{API_BASE}/models/{self.model}:generateContent"

    def generate(self, *, contents: list[dict], system_instruction: str,
                 tools: Optional[list[dict]] = None, temperature: float = 0.1) -> dict[str, Any]:
        """Return the first candidate's ``content`` ({role, parts}). Raises GeminiError."""
        body: dict[str, Any] = {
            "systemInstruction": {"parts": [{"text": system_instruction}]},
            "contents": contents,
            "generationConfig": {"temperature": temperature, "maxOutputTokens": 1024},
        }
        if tools:
            body["tools"] = [{"functionDeclarations": tools}]
            body["toolConfig"] = {"functionCallingConfig": {"mode": "AUTO"}}
        headers = {"x-goog-api-key": self.api_key, "Content-Type": "application/json"}
        try:
            with httpx.Client(transport=self.transport, timeout=self.timeout) as client:
                resp = client.post(self.url, json=body, headers=headers)
        except httpx.HTTPError as exc:
            log.warning("gemini request failed: %s", type(exc).__name__)
            raise GeminiError("request failed") from exc
        if resp.status_code != 200:
            # Never log the body we sent; the response body has no user data.
            log.warning("gemini HTTP %s: %s", resp.status_code, resp.text[:300])
            raise GeminiError(f"http {resp.status_code}")
        try:
            data = resp.json()
            candidate = data["candidates"][0]
            content = candidate.get("content") or {}
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise GeminiError("malformed response") from exc
        if not content.get("parts"):
            raise GeminiError(f"empty response ({candidate.get('finishReason')})")
        content.setdefault("role", "model")
        return content


def get_client() -> Optional[GeminiClient]:
    """A client from env, or None when ``GEMINI_API_KEY`` is not set."""
    key = _env("GEMINI_API_KEY")
    if not key:
        return None
    try:
        timeout = float(_env("GEMINI_TIMEOUT") or DEFAULT_TIMEOUT)
    except ValueError:
        timeout = DEFAULT_TIMEOUT
    return GeminiClient(key, model_name(), transport=_transport, timeout=timeout)
