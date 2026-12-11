"""HTTP hardening: in-memory token-bucket rate limiting, request size limits and security headers.

Rate limits (per process; fine for a single Render instance):
- /v1/auth/*: 10 requests/min per client IP (and per user when a bearer token is present)
- everything else under /v1 and /s: 120 requests/min per client IP and per user
Over the limit -> 429 ``rate_limited`` with ``details.retry_after`` and a ``Retry-After`` header.
Disable with ``RATE_LIMIT_ENABLED=false`` (tests do).

Body size: 6 MB by default (statements are capped at 5 MB), 25 MB for ``/v1/account/restore``.
"""

from __future__ import annotations

import json
import math
import os
import threading
import time
from typing import Optional

import jwt

from .services import tokens as own_tokens

AUTH_RATE = (10, 60.0)
API_RATE = (120, 60.0)
MAX_BODY = 6 * 1024 * 1024
MAX_RESTORE_BODY = 25 * 1024 * 1024
SECURITY_HEADERS = [
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"DENY"),
    (b"referrer-policy", b"no-referrer"),
    (b"strict-transport-security", b"max-age=31536000; includeSubDomains"),
    (b"permissions-policy", b"camera=(), microphone=(), geolocation=()"),
    (b"cross-origin-opener-policy", b"same-origin"),
]


class TokenBucket:
    """capacity tokens refilled continuously over ``per`` seconds, keyed by string."""

    def __init__(self, capacity: int, per: float, max_keys: int = 50_000):
        self.capacity = capacity
        self.rate = capacity / per
        self.max_keys = max_keys
        self._state: dict[str, tuple[float, float]] = {}
        self._lock = threading.Lock()

    def take(self, key: str, now: Optional[float] = None) -> float:
        """Consume one token. Returns 0 when allowed, else seconds until a token is available."""
        now = time.monotonic() if now is None else now
        with self._lock:
            tokens, last = self._state.get(key, (float(self.capacity), now))
            tokens = min(self.capacity, tokens + (now - last) * self.rate)
            if tokens >= 1:
                self._state[key] = (tokens - 1, now)
                if len(self._state) > self.max_keys:
                    self._evict(now)
                return 0.0
            self._state[key] = (tokens, now)
            return (1 - tokens) / self.rate

    def _evict(self, now: float) -> None:
        full = [k for k, (t, last) in self._state.items()
                if t + (now - last) * self.rate >= self.capacity]
        for k in full:
            del self._state[k]
        if len(self._state) > self.max_keys:  # still too big: drop the oldest half
            for k, _ in sorted(self._state.items(), key=lambda kv: kv[1][1])[: len(self._state) // 2]:
                del self._state[k]


def _header(scope, name: bytes) -> Optional[str]:
    for k, v in scope.get("headers") or []:
        if k == name:
            return v.decode("latin-1")
    return None


def client_ip(scope) -> str:
    # Render (and most proxies) append the connecting IP to X-Forwarded-For: trust only the last hop.
    fwd = _header(scope, b"x-forwarded-for")
    if fwd:
        last = fwd.split(",")[-1].strip()
        if last:
            return last
    client = scope.get("client")
    return client[0] if client else "unknown"


def user_key(scope) -> Optional[str]:
    auth = _header(scope, b"authorization") or ""
    scheme, _, token = auth.partition(" ")
    token = token.strip()
    if scheme.lower() == "bearer" and token:
        if own_tokens.is_own_token(token):
            try:
                return "u:" + str(own_tokens.decode_access_token(token).get("sub"))
            except jwt.PyJWTError:
                return None
        return None
    dev = _header(scope, b"x-dev-user")
    if dev and os.getenv("ALLOW_DEV_AUTH", "").lower() == "true":
        return "u:" + dev[:64]
    return None


def _enabled() -> bool:
    return os.getenv("RATE_LIMIT_ENABLED", "true").strip().lower() not in ("false", "0", "no")


class SecurityMiddleware:
    """Pure ASGI middleware (no body buffering, so streaming responses keep working)."""

    def __init__(self, app):
        self.app = app
        self.auth_buckets = TokenBucket(*AUTH_RATE)
        self.api_buckets = TokenBucket(*API_RATE)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path: str = scope.get("path", "")

        # 1. request size
        limit = MAX_RESTORE_BODY if path == "/v1/account/restore" else MAX_BODY
        length = _header(scope, b"content-length")
        if length is not None:
            try:
                too_big = int(length) > limit
            except ValueError:
                too_big = True
            if too_big:
                return await _send_error(send, 413, "payload_too_large",
                                         f"request body too large (max {limit // (1024 * 1024)} MB)")
        else:
            receive = _limited_receive(receive, limit)

        # 2. rate limits
        if _enabled() and (path.startswith("/v1/") or path.startswith("/s/")) and scope.get("method") != "OPTIONS":
            buckets = self.auth_buckets if path.startswith("/v1/auth/") else self.api_buckets
            prefix = "auth" if buckets is self.auth_buckets else "api"
            wait = buckets.take(f"{prefix}:ip:{client_ip(scope)}")
            ukey = user_key(scope)
            if not wait and ukey:
                wait = buckets.take(f"{prefix}:{ukey}")
            if wait:
                retry = max(1, math.ceil(wait))
                return await _send_error(send, 429, "rate_limited", "too many requests, please slow down",
                                         {"retry_after": retry}, [(b"retry-after", str(retry).encode())])

        # 3. security headers
        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                headers = list(message.get("headers") or [])
                present = {k.lower() for k, _ in headers}
                for k, v in SECURITY_HEADERS:
                    if k not in present:
                        headers.append((k, v))
                if path.startswith("/v1/") and b"cache-control" not in present:
                    headers.append((b"cache-control", b"no-store"))
                message = {**message, "headers": headers}
            await send(message)

        try:
            await self.app(scope, receive, send_with_headers)
        except _BodyTooLarge:
            await _send_error(send, 413, "payload_too_large", f"request body too large (max {limit // (1024 * 1024)} MB)")


class _BodyTooLarge(Exception):
    pass


def _limited_receive(receive, limit: int):
    seen = 0

    async def wrapped():
        nonlocal seen
        message = await receive()
        if message["type"] == "http.request":
            seen += len(message.get("body") or b"")
            if seen > limit:
                raise _BodyTooLarge()
        return message

    return wrapped


async def _send_error(send, status: int, code: str, message: str, details=None, extra_headers=None) -> None:
    body = json.dumps({"error": {"code": code, "message": message, "details": details}}).encode()
    headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
    headers += SECURITY_HEADERS + list(extra_headers or [])
    await send({"type": "http.response.start", "status": status, "headers": headers})
    await send({"type": "http.response.body", "body": body})


def install_security(app) -> None:
    app.add_middleware(SecurityMiddleware)
