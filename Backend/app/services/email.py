"""Transactional email: Brevo HTTP API first, SMTP fallback.

Render free instances may block outbound SMTP ports, which is why the HTTP API is tried first.
"""

from __future__ import annotations

import html
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, parseaddr

import httpx

from ..errors import AppError

log = logging.getLogger("moneytrack.email")

BREVO_URL = "https://api.brevo.com/v3/smtp/email"
BRAND = "MoneyTrack"
DEFAULT_SENDER_NAME = "MoneyTrack"
TIMEOUT = 10.0


def _env(name: str) -> str:
    return os.getenv(name, "").strip()


def sender() -> tuple[str, str]:
    """Parse EMAIL_FROM (``Name <a@b>`` or bare ``a@b``) into (name, email)."""
    raw = _env("EMAIL_FROM") or _env("SMTP_USER")
    name, addr = parseaddr(raw)
    return (name.strip() or DEFAULT_SENDER_NAME), addr.strip()


def brevo_configured() -> bool:
    return bool(_env("BREVO_API_KEY") and sender()[1])


def smtp_configured() -> bool:
    return bool(_env("SMTP_HOST") and sender()[1])


def email_enabled() -> bool:
    return brevo_configured() or smtp_configured()


def send_failed() -> AppError:
    return AppError(503, "email_send_failed", "could not send email, please try again later")


def _send_brevo(to: str, subject: str, html_body: str, text_body: str) -> None:
    name, addr = sender()
    payload = {
        "sender": {"name": name, "email": addr},
        "to": [{"email": to}],
        "subject": subject,
        "htmlContent": html_body,
        "textContent": text_body,
    }
    support = _env("SUPPORT_EMAIL")
    if support:
        payload["replyTo"] = {"email": support}
    resp = httpx.post(
        BREVO_URL, json=payload, timeout=TIMEOUT,
        headers={"api-key": _env("BREVO_API_KEY"), "accept": "application/json"},
    )
    if resp.status_code >= 300:
        raise RuntimeError(f"brevo HTTP {resp.status_code}")  # no body: it can echo the address


def _send_smtp(to: str, subject: str, html_body: str, text_body: str) -> None:
    name, addr = sender()
    msg = EmailMessage()
    msg["From"] = formataddr((name, addr))
    msg["To"] = to
    msg["Subject"] = subject
    support = _env("SUPPORT_EMAIL")
    if support:
        msg["Reply-To"] = support
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")
    host = _env("SMTP_HOST")
    port = int(_env("SMTP_PORT") or 587)
    user, password = _env("SMTP_USER"), os.getenv("SMTP_PASSWORD", "")
    ctx = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=TIMEOUT, context=ctx) as s:
            if user:
                s.login(user, password)
            s.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=TIMEOUT) as s:
            s.starttls(context=ctx)
            if user:
                s.login(user, password)
            s.send_message(msg)


def send_email(to: str, subject: str, html_body: str, text_body: str) -> None:
    """Send or raise AppError(503, email_send_failed)."""
    if not email_enabled():
        log.error("no email provider configured (BREVO_API_KEY/SMTP_HOST and EMAIL_FROM)")
        raise send_failed()
    if brevo_configured():
        try:
            _send_brevo(to, subject, html_body, text_body)
            return
        except Exception as exc:  # noqa: BLE001
            log.warning("brevo send failed: %s", exc)
    if smtp_configured():
        try:
            _send_smtp(to, subject, html_body, text_body)
            return
        except Exception as exc:  # noqa: BLE001
            log.warning("smtp send failed: %s", exc)
    raise send_failed()


# ---------------- templates ----------------
_COPY = {
    "verify_email": (
        "Verify your email",
        "Use this code to verify your email and finish setting up MoneyTrack.",
    ),
    "reset_password": (
        "Reset your password",
        "Use this code to reset your MoneyTrack password.",
    ),
    "link_email": (
        "Add this email to your account",
        "Use this code to add this email as a sign-in way for your MoneyTrack account.",
    ),
    "reauth": (
        "Confirm it's you",
        "Use this code to confirm it's you before a sensitive change in MoneyTrack.",
    ),
    "phone_second_factor": (
        "Confirm it's you",
        "Someone is signing in to your MoneyTrack account with your mobile number. "
        "Use this code only if it is you.",
    ),
}


def render_code_email(purpose: str, code: str) -> tuple[str, str, str]:
    title, lead = _COPY[purpose]
    subject = f"{code} is your {BRAND} code"
    support = _env("SUPPORT_EMAIL")
    help_line = f"Questions? Write to {support}." if support else ""
    text_body = (
        f"{BRAND}\n\n{title}\n\n{lead}\n\n    {code}\n\n"
        "This code is valid for 10 minutes.\n"
        "If you didn't request this, ignore this email.\n"
        + (f"\n{help_line}\n" if help_line else "")
    )
    e = html.escape
    help_html = (f'<p style="margin:16px 0 0;font-size:12px;color:#8a8577">{e(help_line)}</p>'
                 if help_line else "")
    html_body = f"""<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f6f4ef">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f4ef;padding:32px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;padding:36px 32px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1b18">
<tr><td>
<p style="margin:0 0 28px;font-family:Georgia,'Times New Roman',serif;font-size:20px;letter-spacing:0.5px;color:#1c1b18">{BRAND}</p>
<h1 style="margin:0 0 8px;font-size:20px;font-weight:600">{e(title)}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.5;color:#4a4740">{e(lead)}</p>
<p style="margin:0 0 24px;padding:18px 0;text-align:center;background:#f6f4ef;border-radius:12px;font-size:34px;font-weight:600;letter-spacing:10px;font-family:'SFMono-Regular',Consolas,Menlo,monospace;color:#1c1b18">{e(code)}</p>
<p style="margin:0 0 6px;font-size:14px;color:#4a4740">This code is valid for 10 minutes.</p>
<p style="margin:0;font-size:13px;color:#8a8577">If you didn't request this, ignore this email.</p>
{help_html}
</td></tr></table>
</td></tr></table>
</body></html>"""
    return subject, html_body, text_body


def send_code_email(to: str, purpose: str, code: str) -> None:
    subject, html_body, text_body = render_code_email(purpose, code)
    send_email(to, subject, html_body, text_body)
