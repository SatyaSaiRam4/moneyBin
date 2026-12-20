"""Every route needs a login unless it is on the public list; one user can never reach another user's rows."""

import re
import uuid

import pytest

# Routes that are public on purpose (sign-in itself, health pings, settlement / invite web pages, warm-up ping).
PUBLIC_PREFIXES = (
    "/v1/auth/config", "/v1/auth/google", "/v1/auth/login", "/v1/auth/signup", "/v1/auth/verify-email",
    "/v1/auth/resend-code", "/v1/auth/refresh", "/v1/auth/password/forgot", "/v1/auth/password/reset",
    "/v1/auth/phone/start", "/v1/auth/phone/verify", "/v1/auth/phone/recovery", "/v1/auth/phone/second-factor",
    "/v1/auth/logout",
)
PUBLIC_EXACT = {
    "/", "/health", "/db-check", "/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect",
}
PUBLIC_PATTERNS = (
    re.compile(r"^/j/\{"),  # group invite web fallback
    re.compile(r"^/s/\{"),  # settlement page with an unguessable token
    re.compile(r"^/v1/attachments/file/\{"),  # signed, short-lived file token
    re.compile(r"^/v1/maya/(warmup|ping)"),
    re.compile(r"^/v1/public/"),
    re.compile(r"^/v1/ready$"),  # readiness probe: no data
    re.compile(r"^/v1/(exports|reports/download)/\{"),  # one-time signed download tokens (410 when expired)
)


def _is_public(path: str) -> bool:
    return (path in PUBLIC_EXACT or path.startswith(PUBLIC_PREFIXES)
            or any(p.match(path) for p in PUBLIC_PATTERNS))


def _routes(client):
    spec = client.get("/openapi.json").json()
    for path, ops in spec["paths"].items():
        for method in ops:
            if method.lower() in ("get", "post", "put", "patch", "delete"):
                yield method.upper(), path


def _fill(path: str) -> str:
    return re.sub(r"\{[^}]+\}", lambda _m: str(uuid.uuid4()), path)


def test_every_private_route_rejects_anonymous_calls(client):
    open_routes = []
    for method, path in _routes(client):
        if _is_public(path):
            continue
        r = client.request(method, _fill(path), json={} if method != "GET" else None)
        if r.status_code != 401:
            open_routes.append((method, path, r.status_code))
    assert not open_routes, f"routes reachable without a login: {open_routes}"


def test_random_ids_of_another_user_are_never_found(user, make_user):
    """With a valid login but someone else's (here: random) ids every id route answers 4xx, never 2xx/5xx."""
    bad = []
    for method, path in _routes(user.c):
        if _is_public(path) or "{" not in path:
            continue
        r = user._call(method, _fill(path), json={} if method != "GET" else None)
        if r.status_code < 400 or r.status_code >= 500:
            bad.append((method, path, r.status_code))
    assert not bad, f"id routes that answered 2xx/5xx for unknown ids: {bad}"


def test_cross_user_access_is_refused_everywhere(make_user):
    from datetime import datetime, timedelta, timezone
    a, b = make_user(), make_user()
    person = a.post("/v1/persons", json={"display_name": "Ravi"}).json()
    tx = a.post("/v1/transactions", json={
        "amount_paise": 12300, "direction": "out", "kind": "expense",
        "occurred_at": "2026-12-02T10:00:00+05:30", "person_id": person["id"]}).json()
    when = (datetime.now(timezone.utc) - timedelta(minutes=2)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    r = a.post("/v1/events/batch", json={"events": [{
        "event_key": "iso-1", "source": "notification", "app_source": "phonepe", "package_name": "com.phonepe.app",
        "amount_paise": 25000, "direction": "out", "occurred_at": when, "parser_version": "2.0.0"}]})
    assert r.status_code == 200, r.text
    note = a.get("/v1/notifications").json()["items"][0]
    budget = a.post("/v1/budgets", json={"amount_paise": 500000, "month": "2026-12"})
    pid, tid, nid = person["id"], tx["id"], note["id"]
    checks = [
        ("GET", f"/v1/persons/{pid}"), ("PATCH", f"/v1/persons/{pid}"),
        ("GET", f"/v1/persons/{pid}/summary"),
        ("GET", f"/v1/transactions/{tid}"), ("PATCH", f"/v1/transactions/{tid}"),
        ("DELETE", f"/v1/transactions/{tid}"),
        ("GET", f"/v1/notifications/{nid}"), ("POST", f"/v1/notifications/{nid}/read"),
        ("POST", f"/v1/notifications/{nid}/action"),
    ]
    if budget.status_code in (200, 201):
        checks.append(("DELETE", f"/v1/budgets/{budget.json()['id']}"))
    for method, path in checks:
        r = b._call(method, path, json={} if method in ("PATCH", "POST") else None)
        assert r.status_code in (403, 404, 422), (method, path, r.status_code)
        assert r.status_code != 422 or method == "POST"  # 422 only where the body is checked before the lookup
    # B's lists never contain A's rows
    assert nid not in [n["id"] for n in b.get("/v1/notifications").json()["items"]]
    assert tid not in [t["id"] for t in b.get("/v1/transactions").json()["items"]]
    assert pid not in [p["id"] for p in b.get("/v1/persons").json()["items"]]
    # A still has everything
    assert a.get(f"/v1/transactions/{tid}").status_code == 200
    assert a.get(f"/v1/notifications/{nid}").status_code == 200
