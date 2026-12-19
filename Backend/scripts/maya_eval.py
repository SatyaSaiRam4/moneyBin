"""Measure how well the REAL Gemini model picks Maya's tools, against the regression corpus.

Owner-run only (needs your own key; it makes real, billable-or-free-tier API calls, one per utterance):

    cd Backend
    export GEMINI_API_KEY=...            # your own key; never commit it, never use it from a phone
    python scripts/maya_eval.py                         # whole corpus, MAYA_MODEL (default model)
    python scripts/maya_eval.py --model gemini-3.5-flash-lite --limit 60
    python scripts/maya_eval.py --lang te --lang hi     # only Telugu and Hindi rows
    python scripts/maya_eval.py --fixture tests/fixtures/maya_holdout.json --json out.json

What it does for each utterance: sends the same system prompt and tool declarations the app uses, reads the model's
FIRST tool call(s), and compares tool name + arguments with the corpus. It does NOT run tools or touch any database
(no user data is involved: the people list is the corpus's fake one), so it is safe to run anywhere.
Printed: pass-rate per language, per intent family, noisy-speech rows, and latency p50 / p95 per call, next to the
offline parser's own score on the same rows ("nlu"). Rows whose expected result is a clarification or "general"
pass when the model asks / answers in text instead of calling a mutating tool.

Cost guide: about 2,800 input tokens + ~100 output tokens per row (see docs/MAYA.md), so the full 413-row corpus is
roughly 1.2M input tokens: a few tens of US cents on the paid tier, free on the free tier (which has rate limits;
use --sleep 1.5).
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import time
from collections import defaultdict
from datetime import date

os.environ.setdefault("DATABASE_URL", "postgresql://eval:eval@localhost:5432/eval")  # never connected to
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from app.services import gemini, maya_nlu, maya_text, maya_tools  # noqa: E402
from app.services.ai_tools import DATA_CLOSE, DATA_OPEN  # noqa: E402

MUTATING = {"propose_cash_transaction", "propose_money_due", "propose_correct_transaction", "propose_link_person",
            "propose_create_person", "propose_delete_transaction", "propose_record_repayment"}


def norm(v):
    if isinstance(v, float) and v.is_integer():
        return int(v)
    if isinstance(v, str):
        return v.strip().lower()
    return v


def args_match(want: dict, got: dict) -> bool:
    """Every expected key must match; extra optional keys from the model are tolerated except for the amount."""
    for k, v in want.items():
        if k not in got or norm(got[k]) != norm(v):
            return False
    return True


def judge(row: dict, calls: list[dict], text: str) -> bool:
    e = row["expect"]
    names = [c.get("name") for c in calls]
    if e.get("clarify") or e["intent"] == "general":
        return not (set(names) & MUTATING)          # asked / answered instead of acting
    if e["intent"] in ("language", "privacy", "stop", "greeting"):
        return True                                 # handled by the app, not by tools (not scored)
    if e["intent"] == "explain":
        return not calls and bool(text)
    if not calls:
        return False
    want = e["tool"]
    hit = [c for c in calls if c.get("name") == want]
    if not hit:
        return False
    return any(args_match(e["args"], c.get("args") or {}) for c in hit)


def pct(a: int, b: int) -> str:
    return f"{100 * a / b:5.1f}%" if b else "   -  "


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fixture", default=os.path.join(os.path.dirname(__file__), "..", "tests", "fixtures",
                                                      "maya_corpus.json"))
    ap.add_argument("--model", default=None, help="model id (default: MAYA_MODEL or the built-in default)")
    ap.add_argument("--lang", action="append", help="en | te | hi | mix (repeatable)")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--sleep", type=float, default=0.0, help="seconds between calls (free-tier rate limits)")
    ap.add_argument("--json", default=None, help="write per-row results here")
    a = ap.parse_args()

    if not gemini.configured():
        print("Set GEMINI_API_KEY first (your own key). Nothing was called.", file=sys.stderr)
        return 2
    doc = json.load(open(a.fixture, encoding="utf-8"))
    today = date.fromisoformat(doc["today"])
    rows = [r for r in doc["rows"] if not a.lang or r["lang"] in a.lang]
    if a.limit:
        rows = rows[:a.limit]
    model = a.model or gemini.maya_model_name()
    system = maya_text.SYSTEM_PROMPT.format(today=today.isoformat(), language="English", open=DATA_OPEN.strip(),
                                            close=DATA_CLOSE)
    decls = maya_tools.declarations()
    print(f"model={model} rows={len(rows)} (tools only; nothing is executed)")

    by_lang: dict = defaultdict(lambda: [0, 0, 0, 0])   # model ok, n, nlu ok, errors
    by_intent: dict = defaultdict(lambda: [0, 0])
    lat: list[float] = []
    out = []
    for i, r in enumerate(rows, 1):
        client = gemini.get_client(model)
        calls: list[dict] = []
        text = ""
        ok = False
        err = ""
        t0 = time.perf_counter()
        try:
            content = client.generate(contents=[{"role": "user", "parts": [{"text": r["text"]}]}],
                                      system_instruction=system, tools=decls, timeout=30)
            parts = content.get("parts") or []
            calls = [p["functionCall"] for p in parts if isinstance(p, dict) and p.get("functionCall")]
            text = "".join(p.get("text", "") for p in parts if isinstance(p, dict) and not p.get("thought"))
            ok = judge(r, calls, text)
        except gemini.GeminiError as exc:
            err = str(exc)
        ms = (time.perf_counter() - t0) * 1000
        lat.append(ms)
        p = maya_nlu.parse(r["text"], doc["people"], today)
        e = r["expect"]
        nlu_ok = (p.intent == e["intent"] or e["intent"] == "general") and (
            (e["intent"] == "general" and p.route == "llm") or bool(e.get("clarify")) == bool(p.clarify) and
            (e.get("clarify") or (p.tool == e["tool"] and p.args == e["args"] or e["intent"] in ("language", "privacy"))))
        s = by_lang[r["lang"]]
        s[0] += ok
        s[1] += 1
        s[2] += bool(nlu_ok)
        s[3] += bool(err)
        k = by_intent[e["intent"]]
        k[0] += ok
        k[1] += 1
        out.append({"id": r["id"], "lang": r["lang"], "text": r["text"], "ok": ok, "ms": round(ms), "error": err,
                    "calls": calls})
        print(f"[{i}/{len(rows)}] {'ok ' if ok else 'BAD'} {ms:6.0f} ms  {r['lang']:3} {r['text'][:60]}"
              + (f"  ERROR {err}" if err else ""))
        if a.sleep:
            time.sleep(a.sleep)

    print("\nPer language (model = real Gemini tool choice; nlu = the offline parser on the same rows)")
    print(f"{'lang':6}{'rows':>6}{'model':>9}{'nlu':>9}{'errors':>8}")
    tot = [0, 0, 0, 0]
    for lang, s in sorted(by_lang.items()):
        print(f"{lang:6}{s[1]:>6}{pct(s[0], s[1]):>9}{pct(s[2], s[1]):>9}{s[3]:>8}")
        tot = [x + y for x, y in zip(tot, s)]
    print(f"{'ALL':6}{tot[1]:>6}{pct(tot[0], tot[1]):>9}{pct(tot[2], tot[1]):>9}{tot[3]:>8}")
    noisy = [(o["ok"]) for o, r in zip(out, rows) if r.get("noisy")]
    print(f"\nnoisy-speech rows: {sum(noisy)}/{len(noisy)} ok")
    print("\nPer intent: " + ", ".join(f"{k} {v[0]}/{v[1]}" for k, v in sorted(by_intent.items())))
    if lat:
        lat.sort()
        print(f"\nlatency per model call: p50 {statistics.median(lat):.0f} ms, p95 {lat[int(len(lat) * .95) - 1]:.0f} ms, "
              f"max {lat[-1]:.0f} ms (network from where you run this, not from a phone)")
    if a.json:
        json.dump(out, open(a.json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"per-row results written to {a.json}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
