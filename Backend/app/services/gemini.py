"""Minimal Google Gemini REST client (generateContent + function calling) over httpx.

No SDK: ``POST {API_BASE}/models/{model}:generateContent`` with header ``x-goog-api-key``.
Fully testable: pass an ``httpx`` transport (e.g. ``httpx.MockTransport``) or set one
module-wide with :func:`set_transport`.

Env:
- ``GEMINI_API_KEY`` (required; missing -> assistant answers 503 ``ai_unavailable``)
- ``GEMINI_MODEL`` (optional; default :data:`DEFAULT_MODEL`)
- ``GEMINI_TIMEOUT`` (optional seconds per request; default 20)
- ``GEMINI_MAX_OUTPUT_TOKENS`` (optional; default 2048. Thinking models count their thoughts against this,
  so the old 1024 could end a turn with ``finishReason: MAX_TOKENS`` and no text at all)
- ``GEMINI_THINKING_LEVEL`` (optional, e.g. ``low``/``minimal``; sent as ``thinkingConfig.thinkingLevel`` only
  when set, so a model that doesn't know the field is never sent it)

Model ids: checked against Google's model list on 14 Dec 2026 (see docs/MAYA.md). ``gemini-3.5-flash-lite``
is a stable id; ``gemini-2.5-flash`` / ``gemini-2.0-flash*`` are shut down and must not be used.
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
# Maya's two tiers (checked against Google's model list on 19 Dec 2026, see docs/MAYA.md). Both are stable ids,
# both can be changed with env vars without a deploy of code: MAYA_MODEL (tool-heavy turns) and MAYA_MODEL_FAST.
DEFAULT_MAYA_MODEL = "gemini-3.8-flash"
DEFAULT_MAYA_FAST_MODEL = "gemini-3.5-flash-lite"
DEFAULT_TIMEOUT = 20.0
DEFAULT_MAX_OUTPUT = 2048
# Ids Google has shut down; if GEMINI_MODEL still names one we fall back to DEFAULT_MODEL instead of
# failing every request with HTTP 404.
RETIRED_MODELS = {
    "gemini-1.5-flash", "gemini-1.5-flash-8b", "gemini-1.5-pro", "gemini-2.0-flash", "gemini-2.0-flash-001",
    "gemini-2.0-flash-lite", "gemini-2.0-flash-lite-001", "gemini-2.5-flash", "gemini-2.5-pro",
    "gemini-2.0-flash-live-001", "gemini-live-2.5-flash-preview",
}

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
    m = _env("GEMINI_MODEL")
    if not m:
        return DEFAULT_MODEL
    if m in RETIRED_MODELS:
        log.warning("GEMINI_MODEL=%s is retired by Google; using %s", m, DEFAULT_MODEL)
        return DEFAULT_MODEL
    return m


def _pick(env_names: tuple[str, ...], default: str) -> str:
    for n in env_names:
        m = _env(n)
        if m:
            if m in RETIRED_MODELS:
                log.warning("%s=%s is retired by Google; using %s", n, m, default)
                return default
            return m
    return default


def maya_model_name() -> str:
    """Model for tool-heavy Maya turns. ``MAYA_MODEL`` (``GEMINI_MODEL`` is the older name and still works)."""
    return _pick(("MAYA_MODEL", "GEMINI_MODEL"), DEFAULT_MAYA_MODEL)


def maya_fast_model_name() -> str:
    """Cheaper model for simple turns. ``MAYA_MODEL_FAST``."""
    return _pick(("MAYA_MODEL_FAST",), DEFAULT_MAYA_FAST_MODEL)


def _int_env(name: str, default: int) -> int:
    try:
        return max(1, int(_env(name) or default))
    except ValueError:
        return default


class GeminiClient:
    def __init__(self, api_key: str, model: str, transport: Optional[httpx.BaseTransport] = None,
                 timeout: float = DEFAULT_TIMEOUT):
        self.api_key = api_key
        self.model = model
        self.transport = transport
        self.timeout = timeout
        # token usage summed over every call made with this client (from ``usageMetadata``)
        self.usage = {"prompt_tokens": 0, "output_tokens": 0, "calls": 0}
        self.max_output_tokens = _int_env("GEMINI_MAX_OUTPUT_TOKENS", DEFAULT_MAX_OUTPUT)
        self.thinking_level = _env("GEMINI_THINKING_LEVEL")

    @property
    def url(self) -> str:
        return f"{API_BASE}/models/{self.model}:generateContent"

    def generate(self, *, contents: list[dict], system_instruction: str,
                 tools: Optional[list[dict]] = None, temperature: float = 0.1,
                 timeout: Optional[float] = None) -> dict[str, Any]:
        """Return the first candidate's ``content`` ({role, parts}). Raises GeminiError.

        ``timeout`` (seconds) overrides the client timeout for this call, so a caller with an overall
        deadline never waits past it.
        """
        gen: dict[str, Any] = {"temperature": temperature, "maxOutputTokens": self.max_output_tokens}
        if self.thinking_level:
            gen["thinkingConfig"] = {"thinkingLevel": self.thinking_level}
        body: dict[str, Any] = {
            "systemInstruction": {"parts": [{"text": system_instruction}]},
            "contents": contents,
            "generationConfig": gen,
        }
        if tools:
            body["tools"] = [{"functionDeclarations": tools}]
            body["toolConfig"] = {"functionCallingConfig": {"mode": "AUTO"}}
        headers = {"x-goog-api-key": self.api_key, "Content-Type": "application/json"}
        try:
            t = self.timeout if timeout is None else max(1.0, min(self.timeout, timeout))
            with httpx.Client(transport=self.transport, timeout=t) as client:
                resp = client.post(self.url, json=body, headers=headers)
        except httpx.HTTPError as exc:
            log.warning("gemini request failed: %s", type(exc).__name__)
            raise GeminiError("request failed") from exc
        if resp.status_code != 200:
            # Never log the body we sent; the response body has no user data.
            log.warning("gemini HTTP %s", resp.status_code)  # never the body: it can echo the question
            raise GeminiError(f"http {resp.status_code}")
        try:
            data = resp.json()
            candidate = data["candidates"][0]
            content = candidate.get("content") or {}
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise GeminiError("malformed response") from exc
        meta = data.get("usageMetadata") or {}
        self.usage["calls"] += 1
        self.usage["prompt_tokens"] += int(meta.get("promptTokenCount") or 0)
        # thoughts are billed as output
        self.usage["output_tokens"] += int(meta.get("candidatesTokenCount") or 0) + int(
            meta.get("thoughtsTokenCount") or 0)
        if not content.get("parts"):
            raise GeminiError(f"empty response ({candidate.get('finishReason')})")
        content.setdefault("role", "model")
        return content


def get_client(model: Optional[str] = None) -> Optional[GeminiClient]:
    """A client from env, or None when ``GEMINI_API_KEY`` is not set. ``model`` overrides the Ask default."""
    key = _env("GEMINI_API_KEY")
    if not key:
        return None
    try:
        timeout = float(_env("GEMINI_TIMEOUT") or DEFAULT_TIMEOUT)
    except ValueError:
        timeout = DEFAULT_TIMEOUT
    return GeminiClient(key, model or model_name(), transport=_transport, timeout=timeout)
