"""API_CONTRACT.md lists every endpoint that exists (and nothing that does not)."""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "scripts"))

from gen_endpoint_index import render  # noqa: E402

BEGIN, END = "<!-- ENDPOINT-INDEX:BEGIN -->", "<!-- ENDPOINT-INDEX:END -->"


def test_contract_endpoint_index_matches_the_app():
    doc = open(os.path.join(os.path.dirname(HERE), "API_CONTRACT.md"), encoding="utf-8").read()
    assert BEGIN in doc and END in doc, "API_CONTRACT.md has no endpoint index block"
    block = doc.split(BEGIN, 1)[1].split(END, 1)[0].strip()
    assert block == render().strip(), (
        "endpoint index is out of date: run `python scripts/gen_endpoint_index.py` and paste it between the markers")
