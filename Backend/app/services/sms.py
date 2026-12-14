"""Text-message (SMS) sending for 6-digit phone codes, behind a small provider abstraction.

``SMS_PROVIDER`` picks the adapter:
- ``msg91``   MSG91 OTP flow API (India DLT friendly). Needs ``MSG91_AUTH_KEY`` and ``MSG91_TEMPLATE_ID``
              (a DLT-approved template with an ``##otp##`` / ``{#var#}`` slot); ``MSG91_SENDER_ID`` optional.
- ``twilio``  Twilio Messages API. Needs ``TWILIO_ACCOUNT_SID``, ``TWILIO_AUTH_TOKEN`` and either
              ``TWILIO_FROM_NUMBER`` or ``TWILIO_MESSAGING_SERVICE_SID``.
- ``console`` development only: the code is logged (and kept in :data:`ConsoleSender.outbox`). Works only
              when ``ALLOW_DEV_AUTH=true``; otherwise it counts as "not configured".

With no usable provider, :func:`sms_enabled` is False and phone sign-in answers 503 ``phone_not_configured``.
Nothing here is activated by default: no paid service is used until its keys are set.
"""

from __future__ import annotations

import logging
import os
import re
from typing import Optional, Protocol

import httpx

from ..errors import AppError

log = logging.getLogger("moneytrack.sms")

TIMEOUT = 10.0


class SmsSendError(Exception):
    pass


class SmsSender(Protocol):
    name: str

    def send_code(self, phone_e164: str, code: str) -> None: ...


def _env(name: str) -> str:
    return os.getenv(name, "").strip()


def _code_text(code: str) -> str:
    return f"{code} is your MoneyTrack code. It is valid for 10 minutes. Do not share it with anyone."


class ConsoleSender:
    """Dev adapter: logs the code. Never sends anything. Only usable with ALLOW_DEV_AUTH=true."""

    name = "console"
    outbox: list[tuple[str, str]] = []

    def send_code(self, phone_e164: str, code: str) -> None:
        ConsoleSender.outbox.append((phone_e164, code))
        del ConsoleSender.outbox[:-200]
        log.warning("[dev sms] code for %s: %s", phone_e164, code)


class Msg91Sender:
    name = "msg91"
    url = "https://control.msg91.com/api/v5/flow/"

    def __init__(self, auth_key: str, template_id: str, sender_id: Optional[str] = None,
                 transport: Optional[httpx.BaseTransport] = None):
        self.auth_key, self.template_id, self.sender_id, self.transport = auth_key, template_id, sender_id, transport

    def send_code(self, phone_e164: str, code: str) -> None:
        body: dict = {"template_id": self.template_id, "short_url": "0",
                      "recipients": [{"mobiles": phone_e164.lstrip("+"), "otp": code, "var": code}]}
        if self.sender_id:
            body["sender"] = self.sender_id
        try:
            with httpx.Client(timeout=TIMEOUT, transport=self.transport) as c:
                r = c.post(self.url, json=body, headers={"authkey": self.auth_key, "accept": "application/json"})
        except httpx.HTTPError as exc:
            raise SmsSendError(f"msg91 unreachable: {exc}") from exc
        if r.status_code >= 300:
            raise SmsSendError(f"msg91 http {r.status_code}")
        try:
            if str(r.json().get("type", "success")).lower() == "error":
                raise SmsSendError("msg91 rejected the message")
        except ValueError:
            pass


class TwilioSender:
    name = "twilio"

    def __init__(self, account_sid: str, auth_token: str, from_number: Optional[str] = None,
                 messaging_service_sid: Optional[str] = None, transport: Optional[httpx.BaseTransport] = None):
        self.sid, self.token = account_sid, auth_token
        self.from_number, self.service = from_number, messaging_service_sid
        self.transport = transport

    def send_code(self, phone_e164: str, code: str) -> None:
        data = {"To": phone_e164, "Body": _code_text(code)}
        if self.service:
            data["MessagingServiceSid"] = self.service
        else:
            data["From"] = self.from_number or ""
        url = f"https://api.twilio.com/2010-04-01/Accounts/{self.sid}/Messages.json"
        try:
            with httpx.Client(timeout=TIMEOUT, transport=self.transport) as c:
                r = c.post(url, data=data, auth=(self.sid, self.token))
        except httpx.HTTPError as exc:
            raise SmsSendError(f"twilio unreachable: {exc}") from exc
        if r.status_code >= 300:
            raise SmsSendError(f"twilio http {r.status_code}")


def get_sender() -> Optional[SmsSender]:
    """The configured adapter, or None when phone codes cannot be sent."""
    provider = _env("SMS_PROVIDER").lower()
    if provider == "console":
        return ConsoleSender() if _env("ALLOW_DEV_AUTH").lower() == "true" else None
    if provider == "msg91":
        key, tpl = _env("MSG91_AUTH_KEY"), _env("MSG91_TEMPLATE_ID")
        return Msg91Sender(key, tpl, _env("MSG91_SENDER_ID") or None) if key and tpl else None
    if provider == "twilio":
        sid, tok = _env("TWILIO_ACCOUNT_SID"), _env("TWILIO_AUTH_TOKEN")
        frm, svc = _env("TWILIO_FROM_NUMBER"), _env("TWILIO_MESSAGING_SERVICE_SID")
        if sid and tok and (frm or svc):
            return TwilioSender(sid, tok, frm or None, svc or None)
    return None


def sms_enabled() -> bool:
    return get_sender() is not None


def not_configured() -> AppError:
    return AppError(503, "phone_not_configured", "phone sign-in is not set up yet; please use Google or email")


def send_failed() -> AppError:
    return AppError(503, "sms_send_failed", "we could not send the text message, please try again later")


def send_code(phone_e164: str, code: str) -> None:
    sender = get_sender()
    if sender is None:
        raise not_configured()
    try:
        sender.send_code(phone_e164, code)
    except SmsSendError as exc:
        log.error("sms send failed via %s: %s", sender.name, exc)
        raise send_failed()


# ---------------- phone numbers ----------------
class PhoneError(ValueError):
    pass


def normalize_phone(raw: str, default_cc: str = "91") -> str:
    """Normalise to E.164 (``+<country><number>``). Indian 10-digit numbers get +91.

    Accepts spaces, dashes, dots, brackets, a leading ``00`` or a national ``0`` trunk prefix.
    Raises PhoneError for anything that cannot be a real number.
    """
    s = (raw or "").strip()
    if not s:
        raise PhoneError("enter a mobile number")
    if re.search(r"[^\d\s\-().+]", s):
        raise PhoneError("a mobile number has only digits")
    plus = s.startswith("+")
    digits = re.sub(r"\D", "", s)
    if not plus and digits.startswith("00"):
        digits, plus = digits[2:], True
    if not plus:
        if len(digits) == 11 and digits.startswith("0"):
            digits = digits[1:]
        if len(digits) == 10:
            digits = default_cc + digits
        elif len(digits) == 12 and digits.startswith(default_cc):
            pass
        else:
            raise PhoneError("enter a 10-digit mobile number")
    if digits.startswith("91"):
        national = digits[2:]
        if len(national) != 10 or national[0] not in "6789":
            raise PhoneError("enter a valid Indian mobile number (10 digits, starting 6-9)")
    if not 8 <= len(digits) <= 15 or digits.startswith("0"):
        raise PhoneError("enter a valid mobile number with its country code")
    return "+" + digits


def mask_phone(e164: str) -> str:
    """'+919876543210' -> '+91 ••••••3210'."""
    if e164.startswith("+91") and len(e164) == 13:
        return f"+91 ••••••{e164[-4:]}"
    return f"{e164[:3]}••••{e164[-3:]}"


def mask_email(email: str) -> str:
    """'satya.r@example.com' -> 'sa•••@example.com'."""
    local, _, domain = email.partition("@")
    return f"{local[:2]}•••@{domain}"
