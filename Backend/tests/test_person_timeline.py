"""People v5: one merged history with a person (all apps, IST months, paging, isolation)."""

from datetime import datetime, timezone

from .test_people_phase2 import ev, person, post


def mk(u, key, amount, direction, at, app="phonepe", upi="munawar@ybl", name="MUNAWAR", **kw):
    return post(u, ev(key, direction=direction, amount_paise=amount, occurred_at=at, app_source=app,
                      counterparty_raw=name, upi_id=upi, **kw))["transactions"][0]


def tl(u, pid, **params):
    r = u.get(f"/v1/persons/{pid}/transactions", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_all_apps_totals_months_and_sources(user):
    p = person(user, "Munawar", upi_id="munawar@ybl")
    mk(user, "a1", 50000, "in", "2026-12-10T10:00:00Z")
    mk(user, "a2", 20000, "out", "2026-12-11T10:00:00Z", app="gpay")
    mk(user, "a3", 10000, "out", "2026-11-05T10:00:00Z", app="paytm")
    j = tl(user, p["id"])
    assert j["total"] == 3 and len(j["items"]) == 3
    assert j["totals"] == {"got_paise": 50000, "paid_paise": 30000, "net_paise": 20000, "count": 3}
    assert [m["month"] for m in j["months"]] == ["2026-12", "2026-11"]
    assert j["months"][0]["got_paise"] == 50000 and j["months"][0]["paid_paise"] == 20000
    labels = {i["source_labels"][0] for i in j["items"]}
    assert labels == {"PhonePe", "Google Pay", "Paytm"}
    # newest first
    assert j["items"][0]["occurred_at"] > j["items"][-1]["occurred_at"]


def test_filter_direction_search_and_period(user):
    p = person(user, "Munawar", upi_id="munawar@ybl")
    b1 = mk(user, "b1", 50000, "in", "2026-12-10T10:00:00Z")
    assert user.patch(f"/v1/transactions/{b1['id']}", json={"note": "rent"}).status_code == 200
    mk(user, "b2", 20000, "out", "2026-12-11T10:00:00Z")
    mk(user, "b3", 10000, "out", "2026-10-05T10:00:00Z")
    assert tl(user, p["id"], direction="in")["total"] == 1
    assert tl(user, p["id"], q="rent")["total"] == 1
    assert tl(user, p["id"], q="200")["items"][0]["amount_paise"] == 20000
    j = tl(user, p["id"], **{"from": "2026-12-01", "to": "2026-12-31"})
    assert j["total"] == 2 and j["totals"]["count"] == 2
    # totals ignore the row filter, so the header does not jump
    j = tl(user, p["id"], direction="in")
    assert j["totals"]["paid_paise"] == 30000


def test_unlinked_payment_with_confirmed_identity_is_included_once_merged_hidden(user):
    p = person(user, "Munawar", upi_id="munawar@ybl")
    a = mk(user, "c1", 30000, "in", "2026-12-10T10:00:00Z")
    # same payment reported again by the bank SMS merges into one row
    b = mk(user, "c1-sms", 30000, "in", "2026-12-10T10:00:30Z", app="bank", source="sms")
    j = tl(user, p["id"])
    assert j["total"] == 1 and j["totals"]["got_paise"] == 30000, (a["id"], b["id"])
    # a similar name never links by itself
    mk(user, "c2", 9900, "in", "2026-12-12T10:00:00Z", upi="other@ybl", name="MUNAWAR KHAN")
    assert tl(user, p["id"])["total"] == 1


def test_month_boundary_is_ist(user):
    p = person(user, "Munawar", upi_id="munawar@ybl")
    # 2026-11-30 19:00 UTC = 2026-12-01 00:30 IST -> December
    mk(user, "d1", 10000, "in", "2026-11-30T19:00:00Z")
    # 2026-11-30 18:00 UTC = 2026-11-30 23:30 IST -> November
    mk(user, "d2", 20000, "in", "2026-11-30T18:00:00Z")
    j = tl(user, p["id"])
    by = {m["month"]: m for m in j["months"]}
    assert by["2026-12"]["got_paise"] == 10000 and by["2026-11"]["got_paise"] == 20000
    dec = tl(user, p["id"], **{"from": "2026-12-01", "to": "2026-12-31"})
    assert dec["total"] == 1 and dec["items"][0]["amount_paise"] == 10000


def test_cursor_paging_large_list(user):
    p = person(user, "Munawar", upi_id="munawar@ybl")
    from connections import engine
    from sqlalchemy import text
    import uuid
    base = datetime(2026, 6, 1, tzinfo=timezone.utc)
    with engine.begin() as c:
        for i in range(260):
            c.execute(text(
                "INSERT INTO transactions (id, owner_id, person_id, amount_paise, currency, direction, kind, status,"
                " occurred_at, source, tags, needs_review) VALUES (:id, :o, :p, :a, 'INR', 'in', 'income', 'success',"
                " :at, 'manual', '{}', false)"),
                {"id": uuid.uuid4(), "o": user.owner, "p": p["id"], "a": 100 + i,
                 "at": base.replace(hour=i % 24, minute=i % 60) .replace(day=1 + (i // 24) % 28)})
    seen, cursor, pages = [], None, 0
    while True:
        j = tl(user, p["id"], limit=100, **({"cursor": cursor} if cursor else {}))
        seen += [i["id"] for i in j["items"]]
        pages += 1
        cursor = j["next_cursor"]
        if not cursor:
            break
    assert len(seen) == len(set(seen)) == 260 and pages == 3
    assert j["totals"]["count"] == 260


def test_other_user_cannot_read_and_data_is_isolated(make_user):
    a, b = make_user(), make_user()
    pa = person(a, "Munawar", upi_id="munawar@ybl")
    mk(a, "e1", 10000, "in", "2026-12-10T10:00:00Z")
    r = b.get(f"/v1/persons/{pa['id']}/transactions")
    assert r.status_code == 404
    pb = person(b, "Munawar", upi_id="munawar@ybl")
    assert tl(b, pb["id"])["total"] == 0
    assert tl(a, pa["id"])["total"] == 1


def test_bad_cursor_is_400(user):
    p = person(user, "X")
    assert user.get(f"/v1/persons/{p['id']}/transactions", params={"cursor": "nope"}).status_code == 400
