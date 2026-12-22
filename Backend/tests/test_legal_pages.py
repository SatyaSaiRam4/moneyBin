"""Play Store legal pages: public, HTML, and they say what the app really does."""

import pytest


@pytest.mark.parametrize("path,title", [
    ("/privacy", "Privacy policy"),
    ("/terms", "Terms of use"),
    ("/delete-account", "Delete your Money Bin account"),
])
def test_legal_pages_are_public_html(client, path, title):
    r = client.get(path)  # no login header at all
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/html")
    assert f"<title>{title} · Money Bin</title>" in r.text
    assert "com.moneybin" in r.text
    for link in ("/privacy", "/terms", "/delete-account"):
        assert f'href="{link}"' in r.text


def test_privacy_policy_covers_play_required_topics(client):
    t = client.get("/privacy").text
    for must in ("bank and business", "never the\nmessage text", "Gemini", "Yes, allow", "do not read your contact list",
                 "HTTPS", "AES-256-GCM", "18+", "No ads", "never sell", "Render", "Supabase", "Delete your account"):
        assert must in t, must


def test_delete_page_matches_the_in_app_buttons(client):
    t = client.get("/delete-account").text
    # Same words as the app (src/i18n/en.ts data.* keys) so a reviewer can follow along.
    for label in ("Delete my account in 7 days", "Stop the delete", "Delete right now instead",
                  "Delete everything now", "Settings → Privacy → Delete my account"):
        assert label in t, label
    assert "What is deleted" in t and "What is kept" in t


def test_support_email_from_env_is_escaped(client, monkeypatch):
    monkeypatch.setenv("SUPPORT_EMAIL", "help+bin@example.com")
    assert 'href="mailto:help+bin@example.com"' in client.get("/delete-account").text
    monkeypatch.setenv("SUPPORT_EMAIL", '<script>x</script>@e.com')
    t = client.get("/privacy").text
    assert "<script>x</script>" not in t and "&lt;script&gt;" in t


def test_without_support_email_pages_point_to_play_listing(client, monkeypatch):
    monkeypatch.delenv("SUPPORT_EMAIL", raising=False)
    assert "Google Play page" in client.get("/terms").text
