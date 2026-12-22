"""Privacy of captured payments: only parsed fields reach the server, and no LLM path can see captured source data."""

import pathlib
import re

from app import schemas
from app.models import SourceEvent
from connections import SessionLocal

APP = pathlib.Path(__file__).resolve().parent.parent / "app"
LLM_MODULES = ["services/gemini.py", "services/maya.py", "services/ai_assistant.py", "services/maya_fast.py",
               "services/maya_nlu.py", "services/maya_tools.py", "services/ai_tools.py", "routers/maya.py",
               "routers/ai.py"]


def test_event_schema_has_no_field_for_raw_text():
    banned = re.compile(r"raw|body|text|message|content|snippet|subject", re.I)
    assert [f for f in schemas.EventIn.model_fields if banned.search(f) and f != "counterparty_raw"] == []  # the printed name is a parsed field


def test_raw_text_sent_by_mistake_is_not_stored(user):
    secret = "RAW-EMAIL-BODY-SECRET-12345"
    e = {"event_key": "k1", "source": "email", "app_source": "bank", "package_name": "com.google.android.gm",
         "amount_paise": 100, "direction": "out", "occurred_at": "2026-12-12T10:00:00.000Z",
         "raw_text": secret, "body": secret, "subject": secret, "message": secret}
    assert user.post("/v1/events/batch", json={"events": [e]}).status_code == 200
    with SessionLocal() as db:
        se = db.query(SourceEvent).filter(SourceEvent.owner_id == user.owner).one()
        assert secret not in str(se.payload)


def test_no_llm_module_reads_captured_source_events():
    """The Gemini / Maya code builds its input from the typed question and tool results only: it never touches the raw
    capture store (SourceEvent rows, the event payload) or the capture queue."""
    for rel in LLM_MODULES:
        src = (APP / rel).read_text(encoding="utf-8")
        assert not re.search(r"\bSourceEvent\b|source_events|sender_header|capture_queue", src), rel
