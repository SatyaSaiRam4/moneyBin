"""Google ID-token verification (Android Credential Manager / Sign in with Google)."""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from typing import Optional

log = logging.getLogger("moneytrack.auth")

GOOGLE_ISSUERS = ("accounts.google.com", "https://accounts.google.com")


class GoogleTokenError(Exception):
    pass


@dataclass(frozen=True)
class GoogleIdentity:
    subject: str
    email: str
    name: Optional[str]
    picture: Optional[str]


def client_ids() -> list[str]:
    return [c.strip() for c in os.getenv("GOOGLE_CLIENT_IDS", "").split(",") if c.strip()]


def web_client_id() -> Optional[str]:
    explicit = os.getenv("GOOGLE_WEB_CLIENT_ID", "").strip()
    if explicit:
        return explicit
    ids = client_ids()
    return ids[0] if ids else None


def verify_google_id_token(token: str) -> GoogleIdentity:
    """Verify signature, expiry, audience, issuer and email_verified. Raises GoogleTokenError."""
    allowed = client_ids()
    if not allowed:
        raise GoogleTokenError("google sign-in is not configured")
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    try:
        # audience=None: we check aud ourselves against the allow-list.
        claims = id_token.verify_oauth2_token(token, google_requests.Request(), audience=None,
                                              clock_skew_in_seconds=10)
    except Exception as exc:  # noqa: BLE001 - ValueError / GoogleAuthError / transport errors
        log.info("google id token rejected: %s", exc)
        raise GoogleTokenError("invalid google token")
    if claims.get("aud") not in allowed:
        raise GoogleTokenError("google token audience not allowed")
    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise GoogleTokenError("invalid google token issuer")
    verified = claims.get("email_verified")
    if not (verified is True or str(verified).lower() == "true"):
        raise GoogleTokenError("google email is not verified")
    email, sub = claims.get("email"), claims.get("sub")
    if not email or not sub:
        raise GoogleTokenError("invalid google token")
    return GoogleIdentity(subject=str(sub), email=email.strip().lower(), name=claims.get("name"),
                          picture=claims.get("picture"))
