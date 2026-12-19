"""Uptime monitors: /health must answer GET and HEAD (UptimeRobot's free plan only sends HEAD)."""
from fastapi.testclient import TestClient

from main import app
from connections import get_db

client = TestClient(app)


def test_health_get_and_head_are_ok():
    g = client.get("/health")
    h = client.head("/health")
    assert g.status_code == 200 and g.json() == {"status": "ok"}
    assert h.status_code == 200 and h.content == b""


def test_root_get_and_head_are_ok():
    assert client.get("/").status_code == 200
    assert client.head("/").status_code == 200


def test_db_check_says_only_connected_and_allows_head():
    g = client.get("/db-check")
    assert g.status_code == 200
    assert g.json() == {"database": "connected"}  # no version string
    assert client.head("/db-check").status_code == 200


def test_db_check_failure_is_a_plain_503_without_internal_details():
    class Broken:
        def execute(self, *a, **k):
            raise RuntimeError("secret host 10.0.0.5 password=hunter2")

    app.dependency_overrides[get_db] = lambda: Broken()
    try:
        r = client.get("/db-check")
    finally:
        app.dependency_overrides.pop(get_db, None)
    assert r.status_code == 503
    assert r.json() == {"database": "unavailable"}
    assert "hunter2" not in r.text and "10.0.0.5" not in r.text
