"""Maya's deterministic language understanding (no model, no network, a few ms).

``parse(text, people=..., today=...)`` -> :class:`Parsed` with a canonical ``intent`` and the ``tool`` + ``args`` the
whitelisted tool layer should run, or a ``clarify`` (one short question with tappable choices), or ``llm`` routing
when the sentence is not understood well enough. Used for (1) the no-LLM fast path for simple questions,
(2) choosing the cheap vs. the strong model, (3) the regression corpus (tests/fixtures/maya_corpus.json).

Design rules: never guess an amount or a person (ambiguous -> clarify); leftover unexplained words lower the
confidence so the sentence goes to the model instead; money is parsed to rupees here and checked/converted to paise by
the tools. Prompt-injection: this module only reads the user's own words, never data from SMS / notes.
"""

from __future__ import annotations

import calendar
import difflib
import re
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Optional

from . import maya_lex as L

FAST_THRESHOLD = 0.85
SCREEN_WORDS: list[tuple[set[str], str]] = [
    ({"people", "persons", "contacts", "friends", "manushulu", "log", "మనుషులు", "వ్యక్తులు", "लोग", "लोगों", "పీపుల్", "పీపుల్స్", "పీపుల్‌", "पीपल", "पीपुल", "पीपल्स"}, "People"),
    ({"payments", "transactions", "lenden", "chellimpulu", "చెల్లింపులు", "లావాదేవీలు", "लेनदेन", "पेमेंट्स", "भुगतान",
      "payment", "పేమెంట్స్"}, "Transactions"),
    ({"budget", "budgets", "బడ్జెట్", "बजट"}, "Budgets"),
    ({"goal", "goals", "లక్ష్యాలు", "लक्ष्य"}, "Goals"),
    ({"report", "reports", "charts", "రిపోర్ట్", "रिपोर्ट"}, "Reports"),
    ({"settings", "setting", "సెట్టింగ్స్", "సెట్టింగులు", "सेटिंग्स", "सेटिंग"}, "Settings"),
    ({"receipts", "vault", "రసీదులు", "रसीद"}, "Vault"),
    ({"recurring", "subscriptions", "subscription"}, "Recurring"),
    ({"dues", "udhar"}, "Money"),
    ({"plan", "planning", "ప్లాన్", "प्लान"}, "Plan"),
    ({"import", "statement"}, "Import"),
    ({"health"}, "Health"),
    ({"review"}, "Review"),
    ({"home", "హోమ్", "होम"}, "Home"),
    ({"accounts", "banks"}, "Accounts"),
    ({"forecast", "forecasts"}, "Forecast"),
    ({"notifications", "alerts"}, "Notifications"),
    ({"categories"}, "Categories"),
    ({"help", "సహాయం", "मदद"}, "Help"),
    ({"tracking", "ట్రాకింగ్", "ट्रैकिंग"}, "TrackingCheck"),
]
LANG_WORDS = {"telugu": "te", "తెలుగు": "te", "तेलुगु": "te", "hindi": "hi", "హిందీ": "hi", "हिंदी": "hi", "हिन्दी": "hi",
              "english": "en", "inglish": "en", "angrezi": "en", "ఇంగ్లీష్": "en", "ఇంగ్లిష్": "en", "अंग्रेज़ी": "en",
              "अंग्रेजी": "en", "इंग्लिश": "en"}
WEEKDAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
DAYS_WORDS = {"days", "day", "din", "roju", "rojulu", "రోజులు", "రోజుల", "दिन", "दिनों"}
OBJ_ME = {"me", "mujhe", "muje", "naku", "naaku", "nakku", "నాకు", "నన్ను", "nannu", "मुझे", "meko", "mereko", "mujhse"}
SUBJ_ME = {"i", "nenu", "నేను", "main", "मैं", "maine", "मैंने", "mainey"}
POSS_ME = {"my", "mera", "meri", "mere", "naa", "నా", "मेरा", "मेरी", "मेरे", "mine"}
ENGLISH_PURPOSE = {"food", "groceries", "grocery", "vegetables", "petrol", "fuel", "diesel", "rent", "medicine",
                   "medicines", "tea", "coffee", "movie", "movies", "bills", "travel", "fees", "clothes", "gift",
                   "lunch", "dinner", "snacks", "tickets", "recharge", "salary"}
# Things a voice must never do: they need the signed-in, unlocked app (PIN / biometrics) so we only open Settings.
SENSITIVE_PHRASES = (" app lock ", " applock ", " pin ", " password ", " fingerprint ", " biometric ", " biometrics ",
                     " delete account ", " delete my account ", " delete all data ", " erase all ", " delete everything ",
                     " log out ", " logout ", " sign out ", " export my data ", " download my data ", " change number ",
                     " change my number ", " remove lock ", " turn off lock ", " पिन ", " पासवर्ड ", " पాస్వర్డ్ ",
                     " పిన్ ", " అకౌంట్ డిలీట్ ", " अकाउंट डिलीट ", " lock off ", " unlock ")
PERSON_NOUNS = {"person", "contact", "vyakti", "వ్యక్తి", "व्यक्ति", "contacts"}
LINK_WORDS = {"link", "attach", "assign", "tag", "jodo", "జోడించు"}
PAYDUE_WORDS = {"ivvali", "ఇవ్వాలి", "dena", "देना", "pay", "payable"}
RECVDUE_WORDS = {"ravali", "రావాలి", "lena", "लेना", "receivable", "lene", "लेने"}
TOPIC_WORDS = {"privacy", "review", "tracking", "budget", "budgets", "goal", "goals", "report", "reports", "people",
               "money", "recurring", "settings", "backup", "category", "categories", "split", "vault", "import", "maya",
               "dues", "payments", "accounts", "safe", "forecast", "alerts"}


@dataclass
class Parsed:
    intent: str
    tool: Optional[str] = None
    args: dict = field(default_factory=dict)
    clarify: Optional[dict] = None       # {"slot": "person", "choices": [...]}
    confidence: float = 0.0
    period: Optional[str] = None         # today | yesterday | week | month | last_month | ... (for templates)
    focus: Optional[str] = None          # paid | received | both (for templates)
    route: str = "llm"                   # fast | local | llm | clarify
    # the word(s) the user said for a person that only LOOKS like the person picked ("shekar" -> "Shekar Ad"):
    # Maya asks "Is it Shekar Ad?" before making the card
    said_person: Optional[str] = None

    def as_dict(self) -> dict:
        return {"intent": self.intent, "tool": self.tool, "args": self.args, "clarify": self.clarify,
                "route": self.route}


# ------------------------------------------------------------------ concept index
_EXACT: dict[str, set[str]] = {}
_NATIVE: list[tuple[str, str]] = []
_FUZZY: list[tuple[str, str]] = []
_MULTI: dict[str, list[tuple[tuple[str, ...], str]]] = {}


def _build() -> None:
    for concept, phrases in L.VOCAB.items():
        for ph in phrases:
            toks = tuple(L.normalize(ph).split()) or (ph,)
            if len(toks) > 1:
                _MULTI.setdefault(toks[0], []).append((toks, concept))
                continue
            t = toks[0]
            _EXACT.setdefault(t, set()).add(concept)
            if re.search(r"[\u0900-\u097f\u0c00-\u0c7f]", t):
                if len(t) >= 3:
                    _NATIVE.append((t, concept))
            elif len(t) >= 5 and concept not in ("RS",):
                _FUZZY.append((t, concept))
    for k in _MULTI:
        _MULTI[k].sort(key=lambda x: -len(x[0]))


_build()
_CACHE: dict[str, frozenset] = {}


def _tag_token(tok: str) -> frozenset:
    if tok in _CACHE:
        return _CACHE[tok]
    out = set(_EXACT.get(tok, ()))
    if not out:
        if re.search(r"[\u0900-\u097f\u0c00-\u0c7f]", tok):
            for pat, c in _NATIVE:
                if tok.startswith(pat):
                    out.add(c)
        elif len(tok) >= 5 and not tok.isdigit():
            for pat, c in _FUZZY:
                if pat[0] == tok[0] and abs(len(pat) - len(tok)) <= 2 and \
                        difflib.SequenceMatcher(None, pat, tok).ratio() >= 0.88:
                    out.add(c)
    res = frozenset(out)
    _CACHE[tok] = res
    return res


@dataclass
class Analysis:
    toks: list[str]
    tags: list[frozenset]
    used: set[int]
    c: set[str]
    amounts: list[float]
    amount_idx: list[list[int]]
    people: list[tuple[int, str, float]]          # (token idx, display name, score)
    ambiguous_people: list[list[str]]
    unknown_names: list[str]
    bank: Optional[str]
    app: Optional[str]
    category: Optional[str]
    leftover: list[str]
    today: date


def _find_people(toks: list[str], used: set[int], people: list[str]):
    found: list[tuple[int, str, float]] = []
    amb: list[list[str]] = []
    for i, t in enumerate(toks):
        if i in used or t.isdigit() or len(t) < 2 or t in L.HONORIFICS:
            continue
        if t in L.STOPWORDS or (t in _EXACT and not any(L.name_score(t, p) >= 0.9 for p in people)):
            continue
        scored = sorted(((L.name_score(t, p), p) for p in people), reverse=True)
        scored = [(s, p) for s, p in scored if s >= 0.85]
        if not scored:
            continue
        top = [p for s, p in scored if scored[0][0] - s < 0.05]
        if len(top) > 1 and i + 1 < len(toks):
            narrowed = [p for p in top if len(p.split()) > 1 and L.phon(p.split()[1]) == L.phon(toks[i + 1])]
            if len(narrowed) == 1:
                top = narrowed
                used.add(i + 1)
        if len(top) > 1 and len({x.split()[0].lower() for x in top}) == 1:
            amb.append(top[:4])
            found.append((i, top[0], scored[0][0]))
        else:
            # a second word of the full name right after ("sagar reddy") picks the exact person
            if i + 1 < len(toks):
                for s, p in scored:
                    pt = p.lower().split()
                    if len(pt) > 1 and L.phon(pt[1]) == L.phon(toks[i + 1]):
                        top = [p]
                        used.add(i + 1)
                        break
            found.append((i, top[0], scored[0][0]))
        used.add(i)
    return found, amb


def analyze(text: str, people: list[str], today: date) -> Analysis:
    norm = L.normalize(text)
    toks = norm.split()
    tags: list[frozenset] = [frozenset() for _ in toks]
    used: set[int] = set()
    i = 0
    while i < len(toks):
        hit = False
        for pat, concept in _MULTI.get(toks[i], ()):
            if tuple(toks[i:i + len(pat)]) == pat:
                for j in range(i, i + len(pat)):
                    tags[j] = tags[j] | {concept}
                    used.add(j)
                i += len(pat)
                hit = True
                break
        if not hit:
            i += 1
    amounts: list[float] = []
    amount_idx: list[list[int]] = []
    rest = list(range(len(toks)))
    # find amounts repeatedly (each on the tokens not yet used)
    work = [t if k not in used else "§" for k, t in enumerate(toks)]
    for k, t in enumerate(toks):          # 12 in "december 12", 7 in "7 days" are not money
        if t in L.MONTH_NAMES or t in DAYS_WORDS:
            for j in (k - 1, k + 1):
                if 0 <= j < len(toks) and re.fullmatch(r"\d{1,3}", toks[j]) and (t in DAYS_WORDS or 1 <= int(toks[j]) <= 31):
                    work[j] = "§"
    appmask: set[int] = set()
    for names in list(L.APPS.values()) + list(L.BANKS.values()):
        for n in names:
            nt = L.normalize(n).split()
            if len(nt) < 2 and n in ("pe", "phone"):
                continue
            for k in range(len(toks) - len(nt) + 1):
                if toks[k:k + len(nt)] == nt and (len(nt) > 1 or len(n) >= 4):
                    appmask.update(range(k, k + len(nt)))
    while True:
        val, idx = L.parse_amount(work)
        if val is None:
            break
        amounts.append(val)
        amount_idx.append(idx)
        for j in idx:
            work[j] = "§"
            used.add(j)
    amt_tokens = {j for idx in amount_idx for j in idx}
    pers, amb = _find_people(toks, used | amt_tokens, people)
    pidx = {i for i, _, _ in pers}
    for i, t in enumerate(toks):
        if i in amt_tokens or i in pidx or i in appmask:
            continue
        tg = _tag_token(t)
        if tg:
            tags[i] = tags[i] | tg
    c: set[str] = set()
    for tg in tags:
        c |= tg
    bank = app = category = None
    joined = " ".join(toks)
    for key, names in L.BANKS.items():
        if any((" " + n + " ") in (" " + joined + " ") or any(t.startswith(n) and len(n) > 3 and
                                                             re.search(r"[\u0900-\u097f\u0c00-\u0c7f]", n) for t in toks)
               for n in (L.normalize(x) for x in names)):
            bank = key
            break
    if bank is None:
        for t in toks:
            for key, names in L.BANKS.items():
                if len(t) >= 5 and any(difflib.SequenceMatcher(None, t, n).ratio() >= 0.8 for n in names if " " not in n and len(n) >= 5):
                    bank = key
    for key, names in L.APPS.items():
        if key != "cash" and any((" " + L.normalize(n) + " ") in (" " + joined + " ") for n in names):
            app = key
            break
    ptok = {i for i, _, _ in pers}
    for cat, words in L.CATEGORY_ALIASES.items():
        ws = {L.normalize(w) for w in words}
        if any(i not in ptok and (t in ws or any(len(w) > 2 and re.search(r"[\u0900-\u097f\u0c00-\u0c7f]", w)
                                                  and t.startswith(w) for w in ws)) for i, t in enumerate(toks)):
            category = cat
            break
    if category is None:
        for i, t in enumerate(toks):
            if i not in ptok and len(t) >= 4 and t.isascii() and t not in L.STOPWORDS:
                for cat, words in L.CATEGORY_ALIASES.items():
                    if any(w.isascii() and len(w) >= 4 and difflib.SequenceMatcher(None, t, L.normalize(w)).ratio() >= 0.8
                           for w in words):
                        category = cat
                        break
            if category:
                break
    people_names = {p for _, p, _ in pers}
    unknown: list[str] = []
    mentioned = {i for i, tg in enumerate(tags) if tg}
    structural = {"TO", "FROM", "NE", "AND", "ME", "THIS", "RS"}
    leftover = []
    for i, t in enumerate(toks):
        if i in used or i in amt_tokens or i in pidx or t in L.STOPWORDS or t in L.HONORIFICS or t in L.MONTH_NAMES \
                or t in DAYS_WORDS or t.isdigit() or t in LANG_WORDS or t in L.MONEY_WORDS or re.fullmatch(r"\d+(st|nd|rd|th)", t):
            continue
        tg = tags[i]
        if tg:
            continue
        if bank and any(t in L.normalize(n).split() for n in L.BANKS[bank]):
            continue
        if app and any(t in L.normalize(n).split() for n in L.APPS[app]):
            continue
        if category and t in {L.normalize(w) for w in L.CATEGORY_ALIASES[category]}:
            continue
        leftover.append(t)
    del rest, mentioned, structural, people_names, unknown
    return Analysis(toks=toks, tags=tags, used=used, c=c, amounts=amounts, amount_idx=amount_idx, people=pers,
                    ambiguous_people=amb, unknown_names=[], bank=bank, app=app, category=category,
                    leftover=leftover, today=today)


# ------------------------------------------------------------------ dates
def _month_range(y: int, m: int) -> tuple[date, date]:
    return date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1])


def _prev_month(d: date) -> tuple[int, int]:
    return (d.year - 1, 12) if d.month == 1 else (d.year, d.month - 1)


def _weekday_before(today: date, wd: int, future: bool = False) -> date:
    if future:
        return today + timedelta(days=(wd - today.weekday() - 1) % 7 + 1)
    return today - timedelta(days=(today.weekday() - wd - 1) % 7 + 1)


def _date_mentions(a: Analysis) -> list[date]:
    out: list[date] = []
    t = a.toks
    for i, tok in enumerate(t):
        m = L.MONTH_NAMES.get(tok)
        if m is None or tok == "mar" and False:
            continue
        day = None
        for j in (i - 1, i + 1):
            if 0 <= j < len(t):
                mm = re.fullmatch(r"(\d{1,2})(?:st|nd|rd|th)?", t[j])
                if mm and 1 <= int(mm.group(1)) <= 31:
                    day = int(mm.group(1))
        if day is None:
            continue
        y = a.today.year
        try:
            d = date(y, m, day)
        except ValueError:
            continue
        if d > a.today:
            d = date(y - 1, m, day)
        out.append(d)
    return out


def parse_period(a: Analysis) -> tuple[Optional[str], Optional[str], Optional[str]]:
    """(from, to, key). Dates ISO. key is for answer templates."""
    today, t, c = a.today, a.toks, a.c
    iso = lambda d: d.isoformat()  # noqa: E731
    mentions = _date_mentions(a)
    if len(mentions) >= 2:
        lo, hi = sorted(mentions[:2])
        return iso(lo), iso(hi), "range"
    if len(mentions) == 1:
        return iso(mentions[0]), iso(mentions[0]), "day"
    # "last 7 days", "pichle 7 din"
    for i, tok in enumerate(t):
        if tok in DAYS_WORDS and i > 0 and t[i - 1].isdigit() and "LAST" in (a.tags[i - 2] if i >= 2 else frozenset()) | \
                ({"LAST"} if "past" in t[:i] else set()):
            n = int(t[i - 1])
            if 1 <= n <= 366:
                return iso(today - timedelta(days=n - 1)), iso(today), f"days:{n}"
    if "DAYBEFORE" in c:
        d = today - timedelta(days=2)
        return iso(d), iso(d), "daybefore"
    for k, tg in enumerate(a.tags):
        for w in WEEKDAYS:
            if f"WEEKDAY_{w}" in tg:
                d = _weekday_before(today, WEEKDAYS.index(w))
                return iso(d), iso(d), "day"
    # explicit month name alone: "in november"
    for tok in t:
        mo = L.MONTH_NAMES.get(tok)
        if mo and not any(re.fullmatch(r"\d{1,2}(st|nd|rd|th)?", x) for x in t):
            y = today.year if mo <= today.month else today.year - 1
            f, e = _month_range(y, mo)
            return iso(f), iso(e), "month_named"

    def after_last(unit: str) -> bool:
        for i, tg in enumerate(a.tags):
            if unit in tg and i > 0 and "LAST" in a.tags[i - 1]:
                return True
            if unit in tg and i > 1 and "LAST" in a.tags[i - 2]:
                return True
        return False
    if "WEEK" in c:
        mon = today - timedelta(days=today.weekday())
        if after_last("WEEK"):
            return iso(mon - timedelta(days=7)), iso(mon - timedelta(days=1)), "last_week"
        return iso(mon), iso(today), "week"
    if "MONTH" in c:
        if after_last("MONTH"):
            y, m = _prev_month(today)
            f, e = _month_range(y, m)
            return iso(f), iso(e), "last_month"
        return iso(today.replace(day=1)), iso(today), "month"
    if "YEAR" in c:
        if after_last("YEAR"):
            return f"{today.year - 1}-01-01", f"{today.year - 1}-12-31", "last_year"
        return f"{today.year}-01-01", iso(today), "year"
    if "TODAY" in c:
        return iso(today), iso(today), "today"
    if "YESTERDAY" in c:
        d = today - timedelta(days=1)
        return iso(d), iso(d), "yesterday"
    return None, None, None


# ------------------------------------------------------------------ helpers
def _name_from(a: Analysis) -> Optional[str]:
    if a.people:
        return a.people[0][1]
    toks = [t for t in a.leftover if not t.isdigit()]
    if toks:
        return " ".join(L.to_latin(t).capitalize() for t in toks[:2])
    return None


def _purpose(a: Analysis) -> Optional[str]:
    cand = None
    for i, t in enumerate(a.toks):
        if t in ("for", "kosam", "కోసం", "ke", "liye", "on") and i + 1 < len(a.toks) and t in ("for", "on"):
            w = [x for x in a.toks[i + 1:i + 3] if x not in L.STOPWORDS and not x.isdigit()
                 and x not in ("today", "yesterday") and not _tag_token(x)]
            if w:
                cand = w[0]
                break
    if cand and cand in ENGLISH_PURPOSE:
        return cand
    for t in a.toks:
        if t in ENGLISH_PURPOSE:
            return t
    if a.category:
        return a.category.lower()
    return cand


def _direction(a: Analysis) -> Optional[str]:
    c, t = a.c, a.toks
    me_obj = "ME" in c and any(("ME" in a.tags[i]) and t[i] in ("me", "mujhe", "muje", "naku", "naaku", "నాకు", "मुझे", "meko", "mereko")
                               for i in range(len(t)))
    if "GIVE3" in c or "NE" in c:
        return "in"
    if "RECV" in c and "SPEND" not in c:
        return "in"
    if "FROM" in c and "PAYOUT" not in c:
        return "in"
    if "NE" in c and me_obj:
        return "in"
    if "PAYOUT" in c:
        if me_obj and ("TO" not in c or any(t[i] in ("me",) for i in range(len(t)))):
            if not any(w in t for w in ("maine", "main", "i", "nenu", "మైనే")):
                return "in"
        if "FROM" in c:
            return "in"
        return "out"
    if "SPEND" in c:
        return "out"
    return None


def _person_choice(a: Analysis) -> Optional[dict]:
    if a.ambiguous_people:
        return {"slot": "person", "choices": a.ambiguous_people[0]}
    return None


def _kw(a: Analysis, *words: str) -> bool:
    return any(w in a.toks for w in words)


# ------------------------------------------------------------------ main
def parse(text: str, people: Optional[list[str]] = None, today: Optional[date] = None) -> Parsed:
    people = people or []
    from . import maya_coverage  # bank limits / tracking state questions (deterministic, same module family)
    cov = maya_coverage.detect(text, people, today)
    if cov is not None:
        return cov
    a = analyze(text, people, today or date.today())
    p = _parse(a)
    p.said_person = _said_person(a, p)
    penalty = 0.0
    if len(a.leftover) >= 3:
        penalty = 0.3
    elif len(a.leftover) == 2:
        penalty = 0.1
    p.confidence = max(0.0, p.confidence - penalty)
    if p.clarify:
        p.route = "clarify"
    elif p.intent == "general" or p.confidence < FAST_THRESHOLD or p.tool is None and p.intent not in LOCAL_INTENTS:
        p.route = "llm"
    elif p.intent in LOCAL_INTENTS:
        p.route = "local"
    else:
        p.route = "fast"
    return p


_SAID_TOOLS = {"propose_cash_transaction", "propose_money_due", "propose_link_person", "propose_record_repayment"}


def _said_person(a: Analysis, p: Parsed) -> Optional[str]:
    """What the user actually said for the person of a new card, when it is NOT that person's full name (the same
    name in any script / spelling counts as the full name): "shekar" for "Shekar Ad". None otherwise."""
    if p.tool not in _SAID_TOOLS or p.clarify or not a.people:
        return None
    i, name, _score = a.people[0]
    if p.args.get("person_name") != name or i >= len(a.toks):
        return None
    one = a.toks[i]
    two = f"{one} {a.toks[i + 1]}" if i + 1 < len(a.toks) else one
    if L.name_score(one, name) >= 1.0 or L.name_score(two, name) >= 1.0:
        return None
    return L.to_latin(one).capitalize() if not one.isascii() else one


LOCAL_INTENTS = {"payment_request", "sensitive", "stop", "language", "privacy", "navigate", "greeting", "tracking_status", "open_report",
                 "download_report", "generate_report", "remind"}


def _parse(a: Analysis) -> Parsed:
    c, t = a.c, a.toks
    if not t:
        return Parsed("general")
    gen = Parsed("general", confidence=0.0)
    joined_t = " " + " ".join(t) + " "
    if any(w in joined_t for w in SENSITIVE_PHRASES):
        return Parsed("sensitive", tool="open_screen", args={"screen": "Settings"}, confidence=0.95)
    lo, hi, pkey = parse_period(a)
    rng = {k: v for k, v in (("from", lo), ("to", hi)) if v}
    mrng = rng or {"from": a.today.replace(day=1).isoformat(), "to": a.today.isoformat()}
    amount = a.amounts[0] if a.amounts else None
    pc = _person_choice(a)

    if re.fullmatch(r"(stop|cancel|ruko|bas|aagu|aapu|ఆపు|ఆగు|रुको|बस|nahi|no|vaddu|వద్దు|नहीं|रहने दो)( \w+)?", " ".join(t)):
        return Parsed("stop", confidence=0.95)
    if re.fullmatch(r"(hi|hello|hey|namaste|namaskaram|నమస్కారం|नमस्ते|hii|hey maya|hi maya|hello maya|maya|మాయ|माया)( maya)?", " ".join(t)):
        return Parsed("greeting", confidence=0.95)
    # language
    lang = next((LANG_WORDS[x] for x in t if x in LANG_WORDS), None)
    if lang and ("LANGUAGE" in c or "SPEAK" in c or any(
            w in t for w in ("మార్చు", "మార్చండి", "మార్చు.", "బదులు", "बदलो", "बदल", "बदलिए", "करो", "కావాలి", "चाहिए", "లో"))):
        return Parsed("language", args={"lang": lang}, confidence=0.95)
    # explain how something works
    topic = [x for x in t if x in TOPIC_WORDS or x in L.CATEGORY_ALIASES]
    if "EXPLAIN" in c and "HOWMUCH" not in c and amount is None:
        return Parsed("explain", args={"topic": " ".join(topic or a.leftover)}, confidence=0.9 if topic else 0.5)
    if "PRIVACY" in c and ("ON" in c or "OFF" in c) and amount is None:
        return Parsed("privacy", args={"on": "OFF" not in c}, confidence=0.93)
    if "PRIVACY" in c and len(t) <= 3:
        return Parsed("privacy", args={"on": True}, confidence=0.8)
    if "TRACKING" in c and "ADD" not in c and amount is None:
        return Parsed("tracking_status", tool="open_screen", args={"screen": "TrackingCheck"}, confidence=0.9)

    # ---- reports
    if "REPORT" in c and amount is None and not ("COMPARE" in c):
        if "DOWNLOAD" in c:
            return Parsed("download_report", tool="open_screen", args={"screen": "Reports"}, confidence=0.9)
        if "GENERATE" in c or "ADD" in c:
            return Parsed("generate_report", tool="open_screen", args={"screen": "Reports"}, confidence=0.9)
        return Parsed("open_report", tool="open_screen", args={"screen": "Reports"}, confidence=0.9)

    # ---- split a bill
    if ("SPLIT" in c or "equally" in t) and amount is not None:
        count = None
        if len(a.amounts) > 1:
            count = int(a.amounts[1])
        elif a.people:
            count = len({n for _, n, _ in a.people}) + 1
        args: dict = {"total_rupees": amount}
        if count:
            args["count"] = count
            return Parsed("split", tool="split_amount", args=args, confidence=0.9)
        return Parsed("split", tool="split_amount", args=args,
                      clarify={"slot": "count", "choices": ["2", "3", "4", "5"]}, confidence=0.6)

    if re.match(r"^(can you |could you |please |pls )?(send|transfer|pay|make a payment|do a payment)\b", " ".join(t)) and \
            "PAYOUT" in c and not ("RECV" in c) and "REMIND" not in c:
        return Parsed("payment_request", confidence=0.9)
    scr0 = next((sc for words, sc in SCREEN_WORDS if any(x in words for x in t)), None)
    if scr0 and "OPEN" in c and amount is None:
        return Parsed("navigate", tool="open_screen", args={"screen": scr0}, confidence=0.92)
    last = "LAST_TX" in c
    # ---- delete / change a payment
    if "DELETE" in c and ("PAYMENTS" in c or last) and "OFF" not in c or ("DELETE" in c and last):
        if last:
            return Parsed("delete_tx", tool="propose_delete_transaction", args={"ref": "last"}, confidence=0.92)
        if amount is not None:
            args = {"ref": "match", "amount_rupees": amount}
            if a.people:
                args["person"] = a.people[0][1]
            return Parsed("delete_tx", tool="propose_delete_transaction", args=args, confidence=0.9)
        return Parsed("delete_tx", clarify={"slot": "payment", "choices": ["last"]}, confidence=0.5)
    if ("CHANGE" in c and ("PAYMENTS" in c or last or amount is not None) and "RENAME" not in c and
            "LANGUAGE" not in c):
        args = {"ref": "last" if last or len(a.amounts) < 2 else "match"}
        new_amt = a.amounts[-1] if a.amounts else None
        if len(a.amounts) >= 2:
            args["amount_rupees"] = new_amt
            args["match_amount_rupees"] = a.amounts[0]
        elif new_amt is not None and not a.category:
            args["amount_rupees"] = new_amt
        if a.category:
            args["category"] = a.category
        if len(args) == 1:
            return Parsed("correct_tx", clarify={"slot": "what", "choices": ["amount", "category"]}, confidence=0.5)
        if not last and len(a.amounts) < 2:
            return Parsed("correct_tx", clarify={"slot": "payment", "choices": ["last"]}, confidence=0.5)
        return Parsed("correct_tx", tool="propose_correct_transaction", args=args, confidence=0.9)
    if "RENAME" in c or ("CHANGE" in c and "name" in t) or ("naam" in t and "CHANGE" in c):
        if a.people:
            new = [x for x in a.leftover][:2]
            if new:
                return Parsed("rename_person", tool="propose_rename_person",
                              args={"name": a.people[0][1], "new_name": " ".join(x.capitalize() for x in new)},
                              clarify=pc, confidence=0.88)
        return Parsed("rename_person", clarify={"slot": "person", "choices": []}, confidence=0.4)
    if (any(w in LINK_WORDS for w in t) or (last and a.people and "ADD" not in c and amount is None and
                                            "HOWMUCH" not in c and "WHO" not in c and "UNKNOWN" not in c)):
        if a.people and (last or "PAYMENTS" in c):
            return Parsed("link_person", tool="propose_link_person",
                          args={"ref": "last", "person_name": a.people[0][1]}, clarify=pc, confidence=0.88)
    if "UNKNOWN" in c and amount is None:
        return Parsed("identify_tx", tool="query_transactions", args={"needs_review": True, "limit": 5}, confidence=0.9)
    if "REVIEW" in c and ("NEED" in c or "PAYMENTS" in c or "OWE" in c) and amount is None:
        return Parsed("needs_review", tool="query_transactions", args={"needs_review": True, "limit": 5},
                      confidence=0.9)
    if ("ADD" in c and (any(w in PERSON_NOUNS for w in t) or "PEOPLE_WORD" in c)) and amount is None:
        name = _name_from(a)
        if name:
            return Parsed("add_person", tool="propose_create_person", args={"name": name}, confidence=0.88)
        return Parsed("add_person", clarify={"slot": "name", "choices": []}, confidence=0.4)

    # ---- repayment / dues with an amount
    owe_words = "OWE" in c
    me_obj = any(x in OBJ_ME for x in t)
    me_subj = any(x in SUBJ_ME for x in t)
    if "REPAY" in c and (amount is not None or a.people):
        who = _name_from(a)
        direction = "in" if ("NE" in c or "GIVE3" in c or "FROM" in c or "RECV" in c or
                             (me_obj and not me_subj) or
                             (a.people and a.people[0][0] == 0 and not me_subj)) else "out"
        if amount is None:
            return Parsed("record_repayment", clarify={"slot": "amount", "choices": []}, confidence=0.5)
        return Parsed("record_repayment", tool="propose_record_repayment",
                      args={"person_name": who, "amount_rupees": amount, "direction": direction},
                      clarify=pc, confidence=0.88 if who else 0.5)
    q_owe = owe_words or "OVERDUE" in c
    if owe_words and amount is not None and not ("WHO" in c or "HOWMUCH" in c):
        who = _name_from(a)
        recv_w = any(w in RECVDUE_WORDS for w in t)
        pay_w = any(w in PAYDUE_WORDS for w in t)
        if _kw(a, "owe", "have", "need", "has") and me_subj and not me_obj:
            payable = True
        elif _kw(a, "owes", "owed", "owe") and me_obj:
            payable = False
        elif recv_w:
            payable = False
        elif pay_w:
            payable = not me_obj
        else:
            payable = "TO" in c and not me_obj
        args = {"person_name": who, "direction": "payable" if payable else "receivable", "amount_rupees": amount}
        due = _due_date(a)
        if due:
            args["due_date"] = due
        return Parsed("add_due", tool="propose_money_due", args=args, clarify=pc, confidence=0.88 if who else 0.5)
    if "REMIND" in c and amount is None:
        return Parsed("remind", tool="open_screen", args={"screen": "UpcomingDues"}, confidence=0.88)
    if q_owe and amount is None and ("WHO" in c or "HOWMUCH" in c or "SHOW" in c or "ME" in c or owe_words) and \
            not (a.people and "WHO" not in c):
        args = {"state": "open"}
        if "OVERDUE" in c:
            args["due"] = "overdue"
        elif "WEEK" in c:
            args["due"] = "this_week"
        pay_w = any(w in PAYDUE_WORDS for w in t)
        payable = (me_subj and _kw(a, "owe")) or _kw(a, "whom") or any(
            w in t for w in ("kisko", "kiske", "किसको", "किसके", "ఎవరికి", "evariki")) or \
            (pay_w and not me_obj and ("WHO" in c or me_subj)) or (_kw(a, "kiska", "किसका") and pay_w)
        if payable:
            args["direction"] = "payable"
        elif me_obj or any(x in ("mera", "mere", "meri", "naa", "నా") for x in t) and "udhar" in t or "WHO" in c or any(w in RECVDUE_WORDS for w in t):
            args["direction"] = "receivable"
        if _kw(a, "dena", "देना") and ("WHO" in c):
            args["direction"] = "payable"
        if "WEEK" in c and ("ivvali" in t or "dena" in t):
            args["direction"] = "payable" if _kw(a, "kiska") else "receivable"
        return Parsed("who_owes", tool="who_owes", args=args, confidence=0.92)
    if a.people and owe_words and amount is None:
        return Parsed("person_total", tool="person_summary", args={"name": a.people[0][1]}, clarify=pc,
                      focus="both", confidence=0.88)

    # ---- navigation (explicit)
    scr = next((s for words, s in SCREEN_WORDS if any(x in words for x in t)), None)
    filters = bool(a.people or a.bank or a.app or a.category or pkey or "RECV" in c or "SPEND" in c)
    if scr and ("OPEN" in c or ("SHOW" in c and not filters and amount is None) or
                (len(t) <= 3 and not filters and amount is None and "HOWMUCH" not in c) or
                (_kw(a, "screen", "page") and not filters)):
        return Parsed("navigate", tool="open_screen", args={"screen": scr}, confidence=0.9)

    # ---- add cash (record)
    qword = "HOWMUCH" in c or "WHO" in c
    if not qword and (amount is not None and ("ADD" in c or "PAYOUT" in c or "GIVE3" in c or "RECV" in c or
                                              "SPEND" in c or "CASH" in c or a.people)) and "SHOW" not in c:
        direction = _direction(a)
        if "income" in t or "salary" in t or "జీతం" in t:
            direction = "in"
        if direction is None and "ADD" in c and (a.category or _kw(a, "for", "kosam", "liye") or "SPEND" in c):
            direction = "out"
        if direction is None:
            return Parsed("add_cash", args={"amount_rupees": amount},
                          clarify={"slot": "direction", "choices": ["paid", "received"]}, confidence=0.6)
        args = {"amount_rupees": amount, "direction": direction}
        if a.people:
            args["person_name"] = a.people[0][1]
        pur = _purpose(a) if not a.people or a.category else _purpose(a)
        if pur and not (a.people and pur in {n.lower() for _, n, _ in a.people}):
            args["purpose"] = pur
        if pkey in ("today", "yesterday", "daybefore", "day"):
            args["date"] = lo
        return Parsed("add_cash", tool="propose_cash_transaction", args=args, clarify=pc, confidence=0.9)
    if "ADD" in c and amount is None and ("SPEND" in c or "CASH" in c or "PAYMENTS" in c) and not qword:
        return Parsed("add_cash", clarify={"slot": "amount", "choices": []}, confidence=0.5)

    # ---- compare
    if "COMPARE" in c:
        named = [L.MONTH_NAMES[x] for x in t if x in L.MONTH_NAMES]
        today = a.today
        if len(named) >= 2:
            ya = today.year if named[0] <= today.month else today.year - 1
            yb = today.year if named[1] <= today.month else today.year - 1
            ma, mb = f"{ya}-{named[0]:02d}", f"{yb}-{named[1]:02d}"
        else:
            y, m = _prev_month(today)
            ma, mb = f"{y}-{m:02d}", f"{today.year}-{today.month:02d}"
        return Parsed("compare_months", tool="compare_months", args={"month_a": ma, "month_b": mb},
                      confidence=0.9)
    if ("SAVINGS" in c or ("SAVE" in c and "HOWMUCH" in c)) and amount is None:
        return Parsed("savings", tool="get_totals", args=mrng, period=pkey or "month", confidence=0.88)
    if "WHERE" in c and ("GO" in c or "SPEND" in c):
        return Parsed("spend_by_category", tool="spend_by_category", args=mrng, period=pkey or "month", confidence=0.9)
    if ("SPEND" in c and "category" in t and "HOWMUCH" not in c) or _kw(a, "categories", "breakdown", "category") and amount is None and "HOWMUCH" not in c:
        return Parsed("spend_by_category", tool="spend_by_category", args=mrng, period=pkey or "month", confidence=0.9)

    # ---- who-based queries
    focus = "received" if ("RECV" in c or "GIVE3" in c or "FROM" in c) and "SPEND" not in c else \
        "paid" if ("PAYOUT" in c or "SPEND" in c) else "both"
    if a.people and amount is None and ("HOWMUCH" in c or "SPEND" in c or "PAYOUT" in c or "RECV" in c or "SHOW" in c
                                         or "HISTORY" in c or "PAYMENTS" in c or "GIVE3" in c):
        if "HISTORY" in c or "SHOW" in c or "PAYMENTS" in c and "HOWMUCH" not in c:
            return Parsed("person_history", tool="query_transactions", clarify=pc,
                          args={"person": a.people[0][1], **rng}, confidence=0.88)
        return Parsed("person_total", tool="person_summary", clarify=pc, focus=focus,
                      args={"name": a.people[0][1], **rng}, confidence=0.9)

    # ---- filtered payments
    direction = "in" if ("RECV" in c and "SPEND" not in c) else "out" if ("SPEND" in c or "PAYOUT" in c) else None
    if a.category and ("HOWMUCH" in c or "SPEND" in c or "SHOW" in c or amount is None):
        if "HOWMUCH" in c or "SPEND" in c or "SHOW" in c or pkey:
            return Parsed("category_spend", tool="query_transactions", period=pkey, focus="paid",
                          args={"category": a.category, "direction": "out", **rng}, confidence=0.9)
    if (a.bank or a.app) and amount is None and ("HOWMUCH" in c or "SHOW" in c or "PAYMENTS" in c or "SPEND" in c
                                                 or "RECV" in c or "ACCOUNT" in c):
        args = {}
        if a.bank:
            args["account"] = a.bank
        if a.app:
            args["app"] = a.app
        if direction:
            args["direction"] = direction
        args.update(rng)
        list_q = "SHOW" in c or "PAYMENTS" in c and "HOWMUCH" not in c
        return Parsed("list_payments" if list_q else "filtered_total", tool="query_transactions", args=args,
                      period=pkey, focus="received" if direction == "in" else "paid" if direction == "out" else "both",
                      confidence=0.9)
    if ("SHOW" in c or ("PAYMENTS" in c and "HOWMUCH" not in c)) and amount is None and (
            "PAYMENTS" in c or "RECV" in c or "SPEND" in c):
        args = dict(rng)
        if direction:
            args["direction"] = direction
        return Parsed("list_payments", tool="query_transactions", args=args, period=pkey,
                      focus="received" if direction == "in" else "paid" if direction == "out" else "both",
                      confidence=0.86 if rng or direction else 0.6)

    # ---- totals
    if amount is None and ("SPEND" in c or "RECV" in c or ("HOWMUCH" in c and ("MONTH" in c or "TODAY" in c))):
        if "RECV" in c and "SPEND" not in c:
            return Parsed("received_total", tool="get_totals", args=mrng, period=pkey or "month", focus="received",
                          confidence=0.9)
        return Parsed("spend_total", tool="get_totals", args=mrng, period=pkey or "month",
                      focus="paid", confidence=0.9 if pkey or "HOWMUCH" in c else 0.8)
    if "BUDGET" in c:
        pass
    return gen


def _due_date(a: Analysis) -> Optional[str]:
    t = a.toks
    for i, tok in enumerate(t):
        if tok in ("by", "before", "tak", "varaku", "లోపు", "तक"):
            for tg_i in range(i, min(i + 3, len(t))):
                for w in WEEKDAYS:
                    if f"WEEKDAY_{w}" in a.tags[tg_i]:
                        return _weekday_before(a.today, WEEKDAYS.index(w), future=True).isoformat()
    ms = _date_mentions(a)
    if ms:
        d = ms[0]
        if d < a.today:
            d = date(d.year + 1, d.month, d.day)
        return d.isoformat()
    return None


def parse_all(text: str, people: Optional[list[str]] = None, today: Optional[date] = None) -> list[Parsed]:
    """Split multi-step requests ("add 200 for food and who owes me") into several parsed commands."""
    single = parse(text, people, today)
    toks = L.normalize(text).split()
    cuts = [i for i, tk in enumerate(toks) if i > 1 and ("AND" in _tag_token(tk) and tk not in ("in",))]
    if not cuts:
        return [single]
    parts, prev = [], 0
    for i in cuts:
        parts.append(" ".join(toks[prev:i]))
        prev = i + 1
    parts.append(" ".join(toks[prev:]))
    parsed = [parse(x, people, today) for x in parts if x.strip()]
    if len(parsed) >= 2 and all(p.tool and p.route == "fast" and not p.clarify for p in parsed) and \
            len({p.intent for p in parsed}) == len(parsed):
        return parsed
    return [single]


# ------------------------------------------------------------------ follow-ups and STT checks
CANCEL_RE = re.compile(r"^(cancel|forget|never mind|nevermind|leave|drop|undo|discard)( it| that| this| the card)?$|"
                       r"^(vaddu|వద్దు|rehne do|रहने दो|nahi chahiye|नहीं चाहिए|cancel cheyyi|cancel karo|रद्द करो|"
                       r"cancel kar do|raddu|రద్దు)( \w+)?$")
READ_TOOLS = {"get_totals", "query_transactions", "spend_by_category", "person_summary", "who_owes"}
MUTATING_INTENTS = {"add_cash", "add_due", "record_repayment", "correct_tx", "delete_tx", "link_person", "add_person",
                    "rename_person"}
_FILLER = {"HOWMUCH", "THIS", "LAST", "AND", "TODAY", "YESTERDAY", "DAYBEFORE", "WEEK", "MONTH", "YEAR", "SHOW"}


def followup(text: str, last: Optional[dict], people: Optional[list[str]] = None,
             today: Optional[date] = None) -> Optional[Parsed]:
    """Short follow-ups that only make sense with the previous turn: "what about yesterday?", "and last month?",
    "only Union Bank", "change it to 600", "cancel that", "show me those". ``last`` = the previous turn's meta
    ({intent, tool, args, period, focus, proposal_id?}). Returns None when the text is a normal command."""
    if not last:
        return None
    people = people or []
    a = analyze(text, people, today or date.today())
    norm = " ".join(a.toks)
    if CANCEL_RE.match(norm) and last.get("proposal_id"):
        return Parsed("cancel_pending", confidence=0.95, route="fast")
    c, lo_tool = a.c, last.get("tool")
    # change the proposal just made: "change it to 600"
    if last.get("proposal_id") and a.amounts and ("CHANGE" in c or _kw(a, "it", "that")) and "LAST_TX" not in c \
            and "PAYMENTS" not in c and len(a.toks) <= 8 and not a.people:
        return Parsed("change_pending", args={"amount_rupees": a.amounts[0]}, confidence=0.9, route="fast")
    if lo_tool not in READ_TOOLS or last.get("intent") == "needs_review":
        return None
    largs = dict(last.get("args") or {})
    lo, hi, pkey = parse_period(a)
    others = c - _FILLER
    other_toks = [x for x in a.leftover]
    # "show me those"
    if ("SHOW" in c or _kw(a, "those", "them", "unhe", "inhe", "అవి", "వాటిని", "वो")) and not pkey and not a.bank \
            and not a.app and not a.category and not a.people and not a.amounts and len(a.toks) <= 5:
        args = {k: v for k, v in largs.items() if k in ("from", "to", "account", "app", "direction", "category",
                                                         "person")}
        if lo_tool == "get_totals":
            args["direction"] = {"spend_total": "out", "received_total": "in"}.get(last.get("intent"), None) or ""
            if not args["direction"]:
                del args["direction"]
        if lo_tool in ("get_totals", "query_transactions"):
            return Parsed("list_payments", tool="query_transactions", args=args, period=last.get("period"),
                          focus=last.get("focus"), confidence=0.9, route="fast")
        return Parsed("navigate", tool="open_screen", args={"screen": "Transactions"}, confidence=0.8, route="local")
    simple = not a.amounts and not a.people and not a.category and not other_toks and len(a.toks) <= 7
    # period only: "and last month?"
    if pkey and simple and not (a.bank or a.app) and not (others - {"WEEKDAY_MON", "WEEKDAY_TUE", "WEEKDAY_WED",
                                                                   "WEEKDAY_THU", "WEEKDAY_FRI", "WEEKDAY_SAT",
                                                                   "WEEKDAY_SUN"}):
        if lo_tool in ("get_totals", "query_transactions", "spend_by_category", "person_summary"):
            args = dict(largs)
            args["from"], args["to"] = lo, hi
            return Parsed(last["intent"], tool=lo_tool, args=args, period=pkey, focus=last.get("focus"),
                          confidence=0.9, route="fast")
        return None
    # filter only: "only Union Bank", "gpay only"
    if (a.bank or a.app) and simple and not pkey and not (others - {"ACCOUNT"}):
        args = dict(largs)
        if a.bank:
            args["account"] = a.bank
        if a.app:
            args["app"] = a.app
        if lo_tool == "get_totals":
            d = {"spend_total": "out", "received_total": "in"}.get(last.get("intent"))
            if d:
                args["direction"] = d
            intent = "filtered_total"
        elif lo_tool == "query_transactions":
            intent = last.get("intent") if last.get("intent") in ("list_payments", "filtered_total") else "filtered_total"
        else:
            return None
        return Parsed(intent, tool="query_transactions", args=args, period=last.get("period"),
                      focus=last.get("focus"), confidence=0.9, route="fast")
    # person switch: "what about Ravi?"
    if len(a.people) == 1 and not a.amounts and len(a.toks) <= 5 and lo_tool == "person_summary":
        args = dict(largs)
        args["name"] = a.people[0][1]
        return Parsed("person_total", tool="person_summary", args=args, focus=last.get("focus"),
                      clarify=_person_choice(a), confidence=0.88, route="fast")
    return None


_TEENS = {"thirteen": "thirty", "fourteen": "forty", "fifteen": "fifty", "sixteen": "sixty", "seventeen": "seventy",
          "eighteen": "eighty", "nineteen": "ninety"}
_TEENS.update({v: k for k, v in list(_TEENS.items())})


def amount_alternatives(text: str, alternatives: Optional[list[dict]] = None,
                        confidence: Optional[float] = None) -> list[float]:
    """Different amounts the recognizer may have meant. >1 value = ask the user (never guess).

    Sources: (1) sound-alike English number words (fifteen / fifty, sixteen / sixty ...), (2) the recognizer's own
    alternatives when they disagree on the amount."""
    out: list[float] = []
    toks = L.normalize(text).split()
    main, _ = L.parse_amount(toks)
    if main is not None:
        out.append(main)
        for i, tk in enumerate(toks):
            nxt = toks[i + 1] if i + 1 < len(toks) else ""
            if tk in _TEENS and (nxt in ("hundred", "thousand", "lakh") or (confidence is not None and confidence < 0.85)):
                alt = toks[:i] + [_TEENS[tk]] + toks[i + 1:]
                v, _ = L.parse_amount(alt)
                if v is not None and v not in out:
                    out.append(v)
    for alt in alternatives or []:
        v, _ = L.parse_amount(L.normalize(alt.get("text", "")).split())
        if v is not None and v not in out:
            out.append(v)
    return out
