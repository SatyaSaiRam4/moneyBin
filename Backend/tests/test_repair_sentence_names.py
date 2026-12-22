"""scripts/repair_sentence_names.py: people saved with a sentence as their name ("Shekhar sent on rupee")."""

import importlib.util
import os
import sys
import uuid

from sqlalchemy import select

from app.models import AuditEvent, Person, Transaction
from app.services.payment_notes import looks_like_sentence
from connections import SessionLocal
from tests.test_payment_dedupe import post, sms

_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts", "repair_sentence_names.py")


def _script():
    spec = importlib.util.spec_from_file_location("repair_sentence_names", _PATH)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod  # its dataclass needs the module registered
    spec.loader.exec_module(mod)
    return mod


def _person(owner: uuid.UUID, name: str) -> uuid.UUID:
    with SessionLocal() as db:
        p = Person(owner_id=owner, display_name=name)
        db.add(p)
        db.commit()
        return p.id


def _names(owner: uuid.UUID) -> dict[uuid.UUID, str]:
    with SessionLocal() as db:
        return {p.id: p.display_name for p in db.execute(select(Person).where(Person.owner_id == owner)).scalars()}


def test_looks_like_sentence():
    assert looks_like_sentence("Shekhar sent on rupee") and looks_like_sentence("Gangadhar send")
    assert looks_like_sentence("రవి 500 పంపాడు") and looks_like_sentence("Ramesh has sent ₹10")
    assert not looks_like_sentence("Munawar") and not looks_like_sentence("Ravi Kumar")
    assert not looks_like_sentence("Amazon Pay") and not looks_like_sentence("Sent")


def test_dry_run_lists_and_changes_nothing(make_user, capsys):
    u = make_user()
    a = _person(u.owner, "Shekhar sent on rupee")
    b = _person(u.owner, "Gangadhar send")
    _person(u.owner, "Munawar")
    before = _names(u.owner)
    assert _script().main(["--owner", str(u.owner)]) == 0
    out = capsys.readouterr().out
    assert f"would rename person {a}: 'Shekhar sent on rupee' -> 'Shekhar'" in out
    assert f"would rename person {b}: 'Gangadhar send' -> 'Gangadhar'" in out
    assert "Munawar" not in out
    assert "2 rename(s), 0 merge(s) proposed, 0 payment(s) listed (dry run, nothing changed)" in out
    assert _names(u.owner) == before


def test_apply_renames_and_audits(make_user, capsys):
    u = make_user()
    a = _person(u.owner, "Shekhar sent on rupee")
    b = _person(u.owner, "Ravi sent 500 for rent")
    c = _person(u.owner, "Munawar")
    assert _script().main(["--owner", str(u.owner), "--apply"]) == 0
    assert "2 person(s) renamed" in capsys.readouterr().out
    assert _names(u.owner) == {a: "Shekhar", b: "Ravi", c: "Munawar"}
    with SessionLocal() as db:
        acts = list(db.execute(select(AuditEvent).where(AuditEvent.owner_id == u.owner,
                                                        AuditEvent.action == "repair_sentence_name")).scalars())
    assert {x.before["display_name"] for x in acts} == {"Shekhar sent on rupee", "Ravi sent 500 for rent"}
    # idempotent
    assert _script().main(["--owner", str(u.owner), "--apply"]) == 0
    assert "0 person(s) renamed, 0 merge(s) proposed" in capsys.readouterr().out


def test_existing_person_gets_a_merge_proposal_and_no_row_is_touched(make_user, capsys):
    u = make_user()
    keep = _person(u.owner, "GANGADHAR")
    dup = _person(u.owner, "Gangadhar send")
    post(u, sms("s1", direction="out", reference="603400000001"))
    with SessionLocal() as db:
        tx = db.execute(select(Transaction).where(Transaction.owner_id == u.owner)).scalar_one()
        tx.person_id = dup
        db.commit()
        tx_id = tx.id
    assert _script().main(["--owner", str(u.owner), "--apply"]) == 0
    out = capsys.readouterr().out
    assert f"merge proposed (not done): person {dup} 'Gangadhar send' is 'GANGADHAR' ({keep})" in out
    assert f"/v1/persons/{keep}/merge" in out
    assert "0 person(s) renamed, 1 merge(s) proposed" in out
    assert _names(u.owner) == {keep: "GANGADHAR", dup: "Gangadhar send"}
    with SessionLocal() as db:
        assert db.get(Transaction, tx_id).person_id == dup
    # the proposed merge, done through the app's merge, folds the sentence person into the real one
    r = u.post(f"/v1/persons/{keep}/merge", json={"other_id": str(dup)})
    assert r.status_code == 200, r.text
    with SessionLocal() as db:
        assert db.get(Transaction, tx_id).person_id == keep


def test_two_sentences_for_one_person_rename_one_and_propose_the_other(make_user, capsys):
    u = make_user()
    first = _person(u.owner, "Shekhar sent on rupee")
    second = _person(u.owner, "Shekhar paid 5 rs")
    assert _script().main(["--owner", str(u.owner), "--apply"]) == 0
    out = capsys.readouterr().out
    assert f"merge proposed (not done): person {second} 'Shekhar paid 5 rs' is 'Shekhar' ({first})" in out
    assert _names(u.owner) == {first: "Shekhar", second: "Shekhar paid 5 rs"}


def test_payment_without_person_is_only_listed(make_user, capsys):
    u = make_user()
    post(u, sms("s1", direction="out", reference="603400000001"))
    with SessionLocal() as db:
        tx = db.execute(select(Transaction).where(Transaction.owner_id == u.owner)).scalar_one()
        tx.person_id, tx.counterparty_raw = None, "Sita gave"
        db.commit()
        tx_id = tx.id
    assert _script().main(["--owner", str(u.owner), "--apply"]) == 0
    out = capsys.readouterr().out
    assert f"payment {tx_id} has no person" in out and "(would be 'Sita')" in out
    with SessionLocal() as db:
        assert db.get(Transaction, tx_id).counterparty_raw == "Sita gave"


def test_other_owners_untouched(make_user, capsys):
    u, other = make_user(), make_user()
    mine = _person(u.owner, "Shekhar sent on rupee")
    theirs = _person(other.owner, "Shekhar sent on rupee")
    assert _script().main(["--owner", str(u.owner), "--apply"]) == 0
    out = capsys.readouterr().out
    assert str(theirs) not in out
    assert _names(u.owner) == {mine: "Shekhar"}
    assert _names(other.owner) == {theirs: "Shekhar sent on rupee"}
