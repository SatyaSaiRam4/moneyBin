"""Maya and Bank Tracking Coverage: understand the questions, phrase the answers (en / te / hi).

Understanding is deterministic (no model). Answers use only what the tools return: the bank policy set, the
profile's own transactions and the capture state the phone reports. Never a guarantee that a bank sent an SMS,
never an invented transaction or balance. The model path may call the same tools but never sees raw
notification / email text: tool results here contain policy figures, counts and times only.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from typing import Optional

from . import bank_policy as bp
from . import maya_lex as L
from . import maya_nlu

INTENTS = {"bank_limit", "tracking_state", "last_capture", "explain_untracked"}
IST = timezone(timedelta(hours=5, minutes=30))

SMS_W = ("sms", "esemes", "message", "messages", "మెసేజ్", "సందేశం", "సందేశాలు", "एसएमएस", "मैसेज", "संदेश", "మెసేజ్లు")
ALERT_W = ("alert", "alerts", "అలర్ట్", "अलर्ट")
LIMIT_W = ("limit", "limits", "threshold", "minimum", "above", "లిమిట్", "పరిమితి", "హద్దు", "सीमा", "लिमिट", "थ्रेशहोल्ड")
EMAIL_W = ("email", "emails", "e mail", "mail", "gmail", "ఈమెయిల్", "ఇమెయిల్", "మెయిల్", "ईमेल", "ई मेल", "मेल")
NOTIF_W = ("notification", "notifications", "phonepe", "gpay", "google pay", "paytm", "bhim", "upi app", "payment app",
           "payment apps", "నోటిఫికేషన్", "నోటిఫికేషన్లు", "नोटिफिकेशन", "नोटिफ़िकेशन")
TRACK_W = ("tracking", "track", "tracked", "capture", "captured", "capturing", "tracker", "ట్రాకింగ్", "ట్రాక్",
           "క్యాప్చర్", "ట్రాకింగ్‌", "ट्रैकिंग", "ट्रैक", "कैप्चर", "కాప్చర్")
STATE_W = ("enabled", "enable", "on", "off", "active", "working", "works", "running", "status", "turned on", "is it",
           "ఆన్", "ఆఫ్", "ఉందా", "పని చేస్తోందా", "చేస్తోందా", "चालू", "बंद", "ऑन", "ऑफ", "है क्या", "काम कर रहा", "सक्रिय")
WHY_W = ("why", "enduku", "endhuku", "kyun", "kyu", "kyon", "ఎందుకు", "क्यों", "क्यूं")
NEG_W = ("not", "didnt", "didn t", "dint", "never", "missing", "missed", "no sms", "isnt", "wasnt", "ledu", "nahi",
         "nahin", "రాలేదు", "లేదు", "లేవు", "కాలేదు", "కాలేదా", "नहीं", "नही", "ना आया", "नहीं हुआ")
SEEN_W = ("show", "showing", "shown", "appear", "appeared", "come", "came", "reflect", "reflected", "record",
          "recorded", "alert", "sms", "message", "captured", "tracked", "tracking", "added", "కనిపించ", "కనిపించలేదు",
          "చూపించ", "दिख", "आया", "नहीं दिखा", "ట్రాక్", "ट्रैक", "క్యాప్చర్", "कैप्चर")
ADD_W = ("add", "record", "note down", "note", "enter", "log", "ఆడ్", "జోడించు", "నమోదు", "జోడించండి", "जोड़ो", "जोड़",
         "ऐड", "एड", "दर्ज")
LAST_W = ("last", "latest", "recent", "most recent", "చివరి", "చివరగా", "ఆఖరి", "आखिरी", "पिछला", "पिछली", "अंतिम")
WHEN_W = ("when", "what time", "kab", "eppudu", "ఎప్పుడు", "कब")
TXN_W = ("transaction", "payment", "txn", "lavadevi", "లావాదేవీ", "చెల్లింపు", "లావాదేవీలు", "लेनदेन", "पेमेंट", "भुगतान")
IN_W = ("received", "credited", "credit", "came in", "got", "incoming", "money in", "వచ్చింది", "వచ్చిన", "जमा",
        "मिला", "आया", "आए", "मिले")


def _has(tl: str, words) -> bool:
    for w in words:
        if re.search(r"[^\x00-\x7f]", w):
            if w in tl:
                return True
        elif re.search(rf"(?<![a-z0-9]){re.escape(w)}(?![a-z0-9])", tl):
            return True
    return False


@lru_cache(maxsize=1)
def _bank_index() -> list[tuple[str, str]]:
    """(lowercase name or abbreviation, bank id) from the bundled policy file, longest first."""
    pairs: list[tuple[str, str]] = []
    for p in bp.bundled_policies():
        names = [p["name"]] + [s for s in p["short_names"] if len(s) >= 3]
        for n in names:
            pairs.append((bp._norm(n), p["bank_id"]))
    pairs.sort(key=lambda t: -len(t[0]))
    return [t for t in pairs if t[0]]


def find_bank(text: str) -> Optional[str]:
    nt = " " + bp._norm(text) + " "
    for name, bid in _bank_index():
        if f" {name} " in nt:
            return bid
    return None


def detect(text: str, people: Optional[list[str]] = None, today: Optional[date] = None) -> Optional[maya_nlu.Parsed]:
    """A coverage question, or None (the normal parser then runs)."""
    tl = " " + L.normalize(text) + " "
    tl = tl.strip()
    if not tl:
        return None
    mine = lambda *ws: _has(tl, ws)  # noqa: E731
    sms, email = mine(*SMS_W), mine(*EMAIL_W)
    notif, track = mine(*NOTIF_W), mine(*TRACK_W)
    adding = mine(*ADD_W)
    a = maya_nlu.analyze(text, people or [], today or date.today())
    amount = a.amounts[0] if a.amounts else None
    why = mine(*WHY_W)

    # why was my Rs 100 payment not tracked / not in the app
    if (why or (mine(*NEG_W) and not adding)) and (track or sms or mine(*SEEN_W)) and not (adding and not why) \
            and (amount is not None or track or sms):
        lo, hi, _ = maya_nlu.parse_period(a)
        args: dict = {"direction": "in" if mine(*IN_W) else "out"}
        if amount is not None:
            args["amount_rupees"] = amount
        if lo and hi:
            args["from"], args["to"] = lo, hi
        return _p("explain_untracked", "explain_untracked", args)

    # the bank's SMS alert limit
    if mine(*LIMIT_W) and (sms or mine(*ALERT_W)) and not email and amount is None and not adding:
        args = {}
        bank = find_bank(text)
        if bank:
            args["bank"] = bank
        return _p("bank_limit", "bank_policy", args)

    # when was my last transaction captured
    if mine(*LAST_W) and (track or sms) and (mine(*WHEN_W) or mine(*TXN_W)) and not adding:
        return _p("last_capture", "tracking_status", {})

    # is email / SMS / payment-app tracking on
    if (email or sms or notif) and (track or mine(*STATE_W)) and mine(*STATE_W, *TRACK_W) and not adding \
            and amount is None and not mine(*LIMIT_W):
        kind = "email" if email else "sms" if sms else "payments"
        return _p("tracking_state", "tracking_status", {"kind": kind})
    return None


def _p(intent: str, tool: str, args: dict) -> maya_nlu.Parsed:
    return maya_nlu.Parsed(intent, tool=tool, args=args, confidence=0.95, route="fast")


# ---------------------------------------------------------------- phrasing
_MONTHS = {
    "en": ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
           "November", "December"],
    "te": ["జనవరి", "ఫిబ్రవరి", "మార్చి", "ఏప్రిల్", "మే", "జూన్", "జూలై", "ఆగస్టు", "సెప్టెంబర్", "అక్టోబర్",
           "నవంబర్", "డిసెంబర్"],
    "hi": ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर",
           "दिसंबर"],
}
_SRC = {
    "sms": {"en": "SMS", "te": "SMS", "hi": "SMS"},
    "notification": {"en": "a payment app alert", "te": "పేమెంట్ యాప్ అలర్ట్", "hi": "पेमेंट ऐप अलर्ट"},
    "email": {"en": "an email alert", "te": "ఈమెయిల్ అలర్ట్", "hi": "ईमेल अलर्ट"},
    "receipt": {"en": "a shared receipt", "te": "షేర్ చేసిన రసీదు", "hi": "शेयर की गई रसीद"},
    "statement": {"en": "a statement", "te": "స్టేట్‌మెంట్", "hi": "स्टेटमेंट"},
    "manual": {"en": "manual entry", "te": "మీరే రాసినది", "hi": "आपकी एंट्री"},
}
_KIND = {"sms": {"en": "SMS tracking", "te": "SMS ట్రాకింగ్", "hi": "SMS ट्रैकिंग"},
         "payments": {"en": "Payment app tracking", "te": "పేమెంట్ యాప్ ట్రాకింగ్", "hi": "पेमेंट ऐप ट्रैकिंग"},
         "email": {"en": "Email tracking", "te": "ఈమెయిల్ ట్రాకింగ్", "hi": "ईमेल ट्रैकिंग"}}


def date_label(lang: str, iso: Optional[str]) -> str:
    if not iso:
        return ""
    d = date.fromisoformat(iso)
    m = _MONTHS[lang][d.month - 1]
    return f"{d.day} {m} {d.year}"


def when_label(lang: str, iso: Optional[str]) -> str:
    if not iso:
        return ""
    dt = datetime.fromisoformat(iso).astimezone(IST)
    h12 = dt.hour % 12 or 12
    ap = ("am" if dt.hour < 12 else "pm") if lang == "en" else ("AM" if dt.hour < 12 else "PM")
    return f"{dt.day} {_MONTHS[lang][dt.month - 1]} {dt.year}, {h12}:{dt.minute:02d} {ap}"


T = {
    "none_banks": {"en": "You haven't chosen your banks yet. Open Tracking and pick them.",
                   "te": "మీరు ఇంకా బ్యాంకులను ఎంచుకోలేదు. ట్రాకింగ్ తెరిచి ఎంచుకోండి.",
                   "hi": "आपने अभी बैंक नहीं चुने हैं। ट्रैकिंग खोलकर चुनें।"},
    "small": {"en": "Smaller payments may still be captured from PhonePe, Google Pay, Paytm or email alerts.",
              "te": "చిన్న చెల్లింపులు PhonePe, Google Pay, Paytm లేదా ఈమెయిల్ అలర్ట్‌ల నుండి కూడా రావచ్చు.",
              "hi": "छोटे भुगतान PhonePe, Google Pay, Paytm या ईमेल अलर्ट से भी पकड़े जा सकते हैं।"},
    "rbi": {"en": "{bank} has no limit of its own on file. The RBI rule says SMS alerts are required above {th}, "
                  "from {eff}. At or below that it depends on the bank.",
            "te": "{bank}కు సొంత పరిమితి నమోదు లేదు. RBI నియమం ప్రకారం {eff} నుండి {th} పైన SMS అలర్ట్ తప్పనిసరి. "
                  "అంతకంటే తక్కువకు బ్యాంక్ ఇష్టం.",
            "hi": "{bank} की अपनी सीमा दर्ज नहीं है। RBI नियम के अनुसार {eff} से {th} से ऊपर SMS अलर्ट ज़रूरी हैं। "
                  "इससे कम पर यह बैंक पर निर्भर है।"},
    "verified_both": {"en": "{bank}: SMS alerts above {th}, {when}.",
                      "te": "{bank}: {th} పైన SMS అలర్ట్‌లు, {when}.",
                      "hi": "{bank}: {th} से ऊपर SMS अलर्ट, {when}."},
    "verified_split": {"en": "{bank}: SMS alerts above {out} when money goes out and above {inn} when it comes in, {when}.",
                       "te": "{bank}: డబ్బు వెళ్ళినప్పుడు {out} పైన, వచ్చినప్పుడు {inn} పైన SMS అలర్ట్‌లు, {when}.",
                       "hi": "{bank}: पैसे जाने पर {out} से ऊपर और आने पर {inn} से ऊपर SMS अलर्ट, {when}."},
    "unconfirmed": {"en": "{bank}: SMS alerts above {th}, but the start date is not confirmed.",
                    "te": "{bank}: {th} పైన SMS అలర్ట్‌లు, కానీ ప్రారంభ తేదీ ధృవీకరించబడలేదు.",
                    "hi": "{bank}: {th} से ऊपर SMS अलर्ट, लेकिन शुरू होने की तारीख़ पक्की नहीं है।"},
    "from": {"en": "from {eff}", "te": "{eff} నుండి", "hi": "{eff} से"},
    "since": {"en": "since {eff}", "te": "{eff} నుండి", "hi": "{eff} से"},
    "tracking_on": {"en": "{kind} is on.", "te": "{kind} ఆన్‌లో ఉంది.", "hi": "{kind} चालू है।"},
    "tracking_off": {"en": "{kind} is off. Open Tracking to turn it on.",
                     "te": "{kind} ఆఫ్‌లో ఉంది. ఆన్ చేయడానికి ట్రాకింగ్ తెరవండి.",
                     "hi": "{kind} बंद है। चालू करने के लिए ट्रैकिंग खोलें।"},
    "tracking_perm": {"en": "{kind} needs permission. Open Tracking to allow it.",
                      "te": "{kind}కు అనుమతి కావాలి. అనుమతించడానికి ట్రాకింగ్ తెరవండి.",
                      "hi": "{kind} को अनुमति चाहिए। अनुमति देने के लिए ट्रैकिंग खोलें।"},
    "tracking_unknown": {"en": "I can't see your phone's {kind} setting from here. Open Tracking to check.",
                         "te": "మీ ఫోన్‌లోని {kind} సెట్టింగ్ నాకు ఇక్కడ కనిపించదు. చూడటానికి ట్రాకింగ్ తెరవండి.",
                         "hi": "मुझे आपके फ़ोन की {kind} सेटिंग यहाँ से नहीं दिखती। देखने के लिए ट्रैकिंग खोलें।"},
    "email_honest": {"en": "It only reads alerts that arrive as notifications, not your whole mailbox, and it can't catch everything.",
                     "te": "ఇది నోటిఫికేషన్‌గా వచ్చే అలర్ట్‌లను మాత్రమే చదువుతుంది, మీ మొత్తం మెయిల్‌బాక్స్‌ను కాదు; అన్నీ పట్టుకోలేదు.",
                     "hi": "यह सिर्फ़ नोटिफ़िकेशन के रूप में आने वाले अलर्ट पढ़ता है, पूरा मेलबॉक्स नहीं, और सब कुछ नहीं पकड़ सकता।"},
    "last_none": {"en": "I haven't captured any payment yet.", "te": "నేను ఇంకా ఏ చెల్లింపును పట్టుకోలేదు.",
                  "hi": "मैंने अभी तक कोई भुगतान नहीं पकड़ा है।"},
    "last_some": {"en": "Your last captured payment was on {when}, from {src}.",
                  "te": "మీ చివరి క్యాప్చర్ అయిన చెల్లింపు {when} న, {src} నుండి.",
                  "hi": "आपका आखिरी कैप्चर हुआ भुगतान {when} को, {src} से।"},
    "found": {"en": "I can see a {amt} payment in your records ({when}), from {src}. If you meant another one, tell me.",
              "te": "మీ రికార్డులలో {amt} చెల్లింపు కనిపిస్తోంది ({when}), {src} నుండి. వేరేది అయితే చెప్పండి.",
              "hi": "आपके रिकॉर्ड में {amt} का भुगतान दिख रहा है ({when}), {src} से। कोई और हो तो बताइए।"},
    "notfound": {"en": "I can't find a {amt} payment in your records for that day. I can't be sure why.",
                 "te": "ఆ రోజు మీ రికార్డులలో {amt} చెల్లింపు కనిపించలేదు. కారణం ఖచ్చితంగా చెప్పలేను.",
                 "hi": "उस दिन आपके रिकॉर्ड में {amt} का भुगतान नहीं मिला। कारण पक्का नहीं बता सकती।"},
    "notfound_noamt": {"en": "I can't tell which payment you mean. Tell me the amount and I'll check your records.",
                       "te": "ఏ చెల్లింపు అని నాకు తెలియడం లేదు. మొత్తం చెబితే రికార్డులు చూస్తాను.",
                       "hi": "मुझे पता नहीं कौन सा भुगतान। रकम बताइए, मैं रिकॉर्ड देखूँगी।"},
    "off_src": {"en": "{kind} is off or not allowed on your phone.",
                "te": "{kind} మీ ఫోన్‌లో ఆఫ్‌లో ఉంది లేదా అనుమతి లేదు.",
                "hi": "{kind} आपके फ़ोन पर बंद है या अनुमति नहीं है।"},
    "may_not": {"en": "{bank} may not send an SMS at or below {th}.",
                "te": "{th} లేదా అంతకంటే తక్కువకు {bank} SMS పంపకపోవచ్చు.",
                "hi": "{th} या उससे कम पर {bank} SMS न भेजे, ऐसा हो सकता है।"},
    "upcoming": {"en": "{bank}'s SMS rule starts on {eff}, so no SMS is promised yet.",
                 "te": "{bank} SMS నియమం {eff} న మొదలవుతుంది, కాబట్టి ఇప్పుడు SMS వస్తుందని హామీ లేదు.",
                 "hi": "{bank} का SMS नियम {eff} से शुरू होता है, इसलिए अभी SMS की गारंटी नहीं।"},
    "expected": {"en": "{bank} should send an SMS above {th}, but delivery is never guaranteed.",
                 "te": "{th} పైన {bank} SMS పంపాలి, కానీ అది అందుతుందని హామీ లేదు.",
                 "hi": "{th} से ऊपर {bank} को SMS भेजना चाहिए, पर पहुँचने की गारंटी नहीं।"},
    "unk_date": {"en": "{bank}'s SMS start date is not confirmed.",
                 "te": "{bank} SMS ప్రారంభ తేదీ ధృవీకరించబడలేదు.",
                 "hi": "{bank} के SMS की शुरुआत की तारीख़ पक्की नहीं है।"},
    "rbi_up": {"en": "{bank} has no limit of its own on file; the RBI rule starts on {eff}.",
               "te": "{bank}కు సొంత పరిమితి నమోదు లేదు; RBI నియమం {eff} న మొదలవుతుంది.",
               "hi": "{bank} की अपनी सीमा दर्ज नहीं है; RBI नियम {eff} से शुरू होता है।"},
    "rbi_may": {"en": "{bank} has no limit of its own on file; at or below {th} the RBI rule leaves it to the bank.",
                "te": "{bank}కు సొంత పరిమితి నమోదు లేదు; {th} లేదా తక్కువకు RBI నియమం బ్యాంక్‌కే వదిలేస్తుంది.",
                "hi": "{bank} की अपनी सीमा दर्ज नहीं है; {th} या कम पर RBI नियम बैंक पर छोड़ता है।"},
    "pick": {"en": "Pick your banks in Tracking and I can check their limits.",
             "te": "మీ బ్యాంకులను ట్రాకింగ్‌లో ఎంచుకుంటే వాటి పరిమితులు చూస్తాను.",
             "hi": "ट्रैकिंग में अपने बैंक चुनें, मैं उनकी सीमाएँ देख लूँगी।"},
    "add_offer": {"en": "PhonePe, Google Pay, Paytm or email alerts may still capture it, or I can add it for you.",
                  "te": "PhonePe, Google Pay, Paytm లేదా ఈమెయిల్ అలర్ట్ ఇంకా పట్టుకోవచ్చు, లేదా నేను జోడించగలను.",
                  "hi": "PhonePe, Google Pay, Paytm या ईमेल अलर्ट अब भी पकड़ सकते हैं, या मैं जोड़ सकती हूँ।"},
}


def _t(key: str, lang: str, **kw) -> str:
    return T[key][lang].format(**kw)


def reply(lang: str, intent: str, res: dict) -> str:
    """Phrase one tool result. Every ₹ figure comes from a ``*_paise`` field of the result."""
    if intent == "bank_limit":
        return _bank_limit(lang, res)
    if intent == "tracking_state":
        return _tracking_state(lang, res)
    if intent == "last_capture":
        return _last_capture(lang, res)
    return _untracked(lang, res)


def _when(lang: str, b: dict) -> str:
    eff = date_label(lang, b.get("effective_date"))
    return _t("since" if b.get("active") else "from", lang, eff=eff)


def _bank_limit(lang: str, res: dict) -> str:
    banks = res.get("banks") or []
    if not banks:
        return _t("none_banks", lang)
    parts = []
    for b in banks[:3]:
        eff = date_label(lang, b.get("effective_date"))
        if b["status"] == "rbi_fallback":
            parts.append(_t("rbi", lang, bank=b["name"], th=b["out"], eff=eff))
        elif b["status"] == "unconfirmed" or not b.get("effective_date"):
            parts.append(_t("unconfirmed", lang, bank=b["name"], th=b["out"]))
        elif b["out_threshold_paise"] == b["in_threshold_paise"]:
            parts.append(_t("verified_both", lang, bank=b["name"], th=b["out"], when=_when(lang, b)))
        else:
            parts.append(_t("verified_split", lang, bank=b["name"], out=b["out"], inn=b["in"], when=_when(lang, b)))
    parts.append(_t("small", lang))
    return " ".join(parts)


def _tracking_state(lang: str, res: dict) -> str:
    kind = res.get("kind") or "sms"
    name = _KIND[kind][lang]
    st = ((res.get("sources") or {}).get(kind) or {}).get("state", "unknown")
    key = {"on": "tracking_on", "off": "tracking_off", "needs_permission": "tracking_perm"}.get(st, "tracking_unknown")
    text = _t(key, lang, kind=name)
    if kind == "email" and st == "on":
        text += " " + _t("email_honest", lang)
    return text


def _last_capture(lang: str, res: dict) -> str:
    if not res.get("last_capture_at"):
        return _t("last_none", lang)
    src = _SRC.get(res.get("last_source") or "", {}).get(lang, "")
    return _t("last_some", lang, when=when_label(lang, res["last_capture_at"]), src=src)


def _untracked(lang: str, res: dict) -> str:
    amt = res.get("amount")
    if not amt:
        return _t("notfound_noamt", lang)
    found = res.get("found") or []
    if found:
        f = found[0]
        return _t("found", lang, amt=amt, when=when_label(lang, f["occurred_at"]),
                  src=_SRC.get(f["source"], _SRC["manual"])[lang])
    out = [_t("notfound", lang, amt=amt)]
    for kind, st in (res.get("sources") or {}).items():
        if st.get("state") in ("off", "needs_permission"):
            out.append(_t("off_src", lang, kind=_KIND[kind][lang]))
    banks = res.get("banks") or []
    if not banks:
        out.append(_t("pick", lang))
    for b in banks[:2]:
        st = b["state"]
        eff = date_label(lang, b.get("effective_date"))
        if b["status"] == "rbi_fallback":
            out.append(_t("rbi_up" if st == "upcoming" else "rbi_may" if st == "may_not_send" else "expected", lang,
                          bank=b["name"], eff=eff, th=b["threshold"]))
        else:
            out.append(_t({"may_not_send": "may_not", "upcoming": "upcoming", "expected": "expected",
                           "unknown_date": "unk_date"}[st], lang, bank=b["name"], th=b["threshold"], eff=eff))
    out.append(_t("add_offer", lang))
    return " ".join(out)
