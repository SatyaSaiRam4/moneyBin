"""Maya language data: vocabulary (English / Telugu / Hindi, native script and English letters), number words,
money phrasing, a small transliterator and name matching across scripts.

Pure data + pure functions. Used by :mod:`maya_nlu`. The phone has its own (smaller) copy in
``moneybin/src/maya``; both are tested against ``tests/fixtures/maya_corpus.json``.
"""

from __future__ import annotations

import difflib
import re
import unicodedata
from typing import Optional

# ------------------------------------------------------------------ digits / normalising
_DIGITS = {c: str(i) for i, c in enumerate("०१२३४५६७८९")}
_DIGITS.update({c: str(i) for i, c in enumerate("౦౧౨౩౪౫౬౭౮౯")})


def ascii_digits(s: str) -> str:
    return "".join(_DIGITS.get(c, c) for c in s)


def normalize(text: str) -> str:
    """Lowercase, ASCII digits, no punctuation (keeps ₹ as 'rs', decimals and 5k)."""
    s = unicodedata.normalize("NFC", ascii_digits(text)).lower()
    s = s.replace("₹", " rs ").replace("rs.", " rs ").replace("/-", " ")
    s = re.sub(r"(?<=\d),(?=\d{2,3}\b)", "", s)                  # 2,500 -> 2500
    s = re.sub(r"(?<=\d)(?=[a-z\u0900-\u097f\u0c00-\u0c7f])", " ", s)  # 500rs / 5k handled below
    s = re.sub(r"(?<=[a-z])(?=\d)", " ", s)                      # rs500 -> rs 500
    s = re.sub(r"(?<=\d)\s+(?=k\b)", "", s)                      # "5 k" -> "5k"
    s = re.sub(r"(?<=\d)(?=k\b)", "", s)
    s = re.sub(r"[“”\"'`!?।|:;()\[\]{}*#@]", " ", s)
    s = re.sub(r"(?<!\d)[.,](?!\d)", " ", s)
    s = re.sub(r"(?<=\d)k\b", "k", s)
    return re.sub(r"\s+", " ", s).strip()


# ------------------------------------------------------------------ transliteration (rough, for matching only)
_DEV_C = dict(zip("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहळ",
                  "k kh g gh n ch chh j jh n t th d dh n t th d dh n p ph b bh m y r l v sh sh s h l".split()))
_DEV_V = dict(zip("अआइईउऊऋएऐओऔ", "a aa i ee u oo ri e ai o au".split()))
_DEV_M = dict(zip("ािीुूृेैोौ", "aa i ee u oo ri e ai o au".split()))
_TEL_C = dict(zip("కఖగఘచఛజఝటఠడఢణతథదధనపఫబభమయరలవశషసహళఱ",
                  "k kh g gh ch chh j jh t th d dh n t th d dh n p ph b bh m y r l v sh sh s h l r".split()))
_TEL_V = dict(zip("అఆఇఈఉఊఋఎఏఐఒఓఔ", "a aa i ee u oo ru e e ai o o au".split()))
_TEL_M = dict(zip("ాిీుూృెేైొోౌ", "aa i ee u oo ru e e ai o o au".split()))
_TEL_C["ఞ"] = "n"
_DEV_C["ङ"] = "n"


def _translit(word: str, cons: dict, vows: dict, mats: dict) -> str:
    out: list[str] = []
    i = 0
    while i < len(word):
        c = word[i]
        if c in cons:
            nxt = word[i + 1] if i + 1 < len(word) else ""
            out.append(cons[c])
            if nxt in mats:
                out.append(mats[nxt])
                i += 1
            elif nxt in ("्", "్"):
                i += 1
            elif nxt:
                out.append("a")
        elif c in vows:
            out.append(vows[c])
        elif c in "ंఁంँ":
            out.append("n")
        elif c == "ः" or c == "ః":
            out.append("h")
        elif c.isascii():
            out.append(c)
        i += 1
    return "".join(out)


def to_latin(word: str) -> str:
    """Rough Latin spelling of a Devanagari / Telugu word (ASCII words pass through)."""
    if re.search(r"[\u0900-\u097f]", word):
        return _translit(word, _DEV_C, _DEV_V, _DEV_M)
    if re.search(r"[\u0c00-\u0c7f]", word):
        return _translit(word, _TEL_C, _TEL_V, _TEL_M)
    return word


def phon(word: str) -> str:
    """Phonetic key for name matching: 'saagar', 'sagar', 'सागर' and 'సాగర్' all give 'sagar'."""
    w = to_latin(word.lower())
    for a, b in (("aa", "a"), ("ee", "i"), ("ii", "i"), ("oo", "u"), ("ou", "u"), ("w", "v"), ("z", "j"),
                 ("ph", "f"), ("th", "t"), ("dh", "d"), ("kh", "k"), ("gh", "g"), ("bh", "b"), ("sh", "s"),
                 ("chh", "c"), ("ch", "c"), ("y", "i"), ("ck", "k"), ("q", "k"), ("x", "ks")):
        w = w.replace(a, b)
    w = re.sub(r"(.)\1+", r"\1", w)
    return w


def skeleton(word: str) -> str:
    k = phon(word)
    return k[:1] + re.sub(r"[aeiou]", "", k[1:])


HONORIFICS = {"bhai", "bhaiya", "bhaiyya", "anna", "annaya", "garu", "ji", "sir", "akka", "amma", "madam", "mam",
              "uncle", "aunty", "babu", "sahab", "saab", "gaaru", "భాయ్", "అన్న", "గారు", "జీ", "భయ్యా", "भाई", "जी",
              "भैया", "अन्ना", "साहब"}


def name_score(query: str, candidate: str) -> float:
    q = [t for t in query.lower().split() if t not in HONORIFICS]
    c = candidate.lower().split()
    if not q or not c:
        return 0.0
    qk, ck = " ".join(phon(t) for t in q), " ".join(phon(t) for t in c)
    if qk == ck:
        return 1.0
    # first-name match ("sagar" vs "Sagar Reddy")
    if len(q) == 1 and phon(q[0]) == phon(c[0]):
        return 0.95
    if len(q) == 1 and skeleton(q[0]) == skeleton(c[0]) and len(skeleton(c[0])) >= 3:
        return 0.9
    r = difflib.SequenceMatcher(None, qk, ck).ratio()
    return r if r >= 0.85 else 0.0


# ------------------------------------------------------------------ number words
_UNITS_EN = {"zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
             "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
             "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30,
             "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}
# Hindi (roman + Devanagari). Words equal to English (do, char, das) are kept: a number only starts from a
# digit-like word or when a multiplier (sau / hazaar) follows, see parse_amount.
_UNITS_HI = {
    "ek": 1, "do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5, "chhe": 6, "che": 6, "chah": 6,
    "saat": 7, "aath": 8, "nau": 9, "das": 10, "dus": 10, "gyarah": 11, "barah": 12, "terah": 13, "chaudah": 14,
    "pandrah": 15, "solah": 16, "satrah": 17, "atharah": 18, "unnis": 19, "bees": 20, "pachis": 25, "pachchis": 25,
    "tees": 30, "chalis": 40, "pachas": 50, "pachaas": 50, "saath": 60, "sattar": 70, "assi": 80, "nabbe": 90,
    "पांच": 5, "पाँच": 5, "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "छह": 6, "छः": 6, "सात": 7, "आठ": 8, "नौ": 9,
    "दस": 10, "ग्यारह": 11, "बारह": 12, "पंद्रह": 15, "बीस": 20, "पच्चीस": 25, "तीस": 30, "चालीस": 40,
    "पचास": 50, "साठ": 60, "सत्तर": 70, "अस्सी": 80, "नब्बे": 90,
    "dhai": 2.5, "dedh": 1.5, "sawa": 1.25, "saade": 0,  # handled specially
    "ढाई": 2.5, "डेढ़": 1.5, "डेढ": 1.5,
}
_UNITS_TE = {
    "okati": 1, "oka": 1, "rendu": 2, "moodu": 3, "mudu": 3, "naalugu": 4, "nalugu": 4, "aidu": 5, "aaidu": 5,
    "aaru": 6, "aru": 6, "edu": 7, "enimidi": 8, "tommidi": 9, "padi": 10, "padakondu": 11, "pannendu": 12,
    "pandrendu": 12, "padihenu": 15, "iravai": 20, "ibbai": 20, "muppai": 30, "nalabhai": 40, "nalubhai": 40,
    "yabhai": 50, "debbhai": 60, "ebhai": 70, "enabhai": 80, "tombhai": 90, "iruvai": 20, "irvai": 20,
    "ఒకటి": 1, "ఒక": 1, "రెండు": 2, "మూడు": 3, "నాలుగు": 4, "ఐదు": 5, "ఆరు": 6, "ఏడు": 7, "ఎనిమిది": 8,
    "తొమ్మిది": 9, "పది": 10, "ఇరవై": 20, "ముప్పై": 30, "నలభై": 40, "యాభై": 50, "అరవై": 60, "డెబ్బై": 70,
    "ఎనభై": 80, "తొంభై": 90,
}
_HUND = {"hundred", "sau", "sao", "सौ", "vandalu", "vanda", "nooru", "noorlu", "వందలు", "వంద", "నూరు", "వందల"}
_THOU = {"thousand", "hazaar", "hazar", "hajar", "hajaar", "हज़ार", "हजार", "veyyi", "veelu", "veyi", "velu", "వేలు",
         "వెయ్యి", "వేల", "grand"}
_LAKH = {"lakh", "lakhs", "lac", "lacs", "laksha", "lakshalu", "लाख", "లక్ష", "లక్షలు", "laksh"}
_CRORE = {"crore", "crores", "karod", "कोटि", "करोड़", "करोड", "కోటి"}
# Telugu contractions: aidondalu = 500, rendondalu = 200
_TE_CONTRACT = {"rendondalu": 200, "moodondalu": 300, "naaluguvandalu": 400, "aidondalu": 500, "aaruvandalu": 600,
                "edondalu": 700, "enimidivandalu": 800, "tommidivandalu": 900, "ఐదొందలు": 500, "రెండొందలు": 200,
                "మూడొందలు": 300, "ఆరొందలు": 600, "ఏడొందలు": 700}
_UNITS = {**_UNITS_EN, **_UNITS_HI, **_UNITS_TE}
_MULT = {**{w: 100 for w in _HUND}, **{w: 1000 for w in _THOU}, **{w: 100_000 for w in _LAKH},
         **{w: 10_000_000 for w in _CRORE}}
_AMBIG_EN = {"do", "char", "das", "che", "nau", "sawa", "saat", "one", "oka", "edu", "padi", "aru", "ek"}
MONEY_WORDS = {"rs", "rupees", "rupee", "rupaye", "rupay", "rupayi", "rupayalu", "rupaiya", "rupaiye", "inr",
               "bucks", "రూపాయలు", "రూపాయి", "రూ", "రూపాయల", "रुपये", "रुपए", "रुपया", "रु", "rupiah"}


def _tok_value(tok: str) -> Optional[tuple[str, float]]:
    """('num', v) for numeric tokens, ('mult', m) for sau / hazaar / lakh, None otherwise."""
    if re.fullmatch(r"\d+(\.\d+)?", tok):
        return "num", float(tok)
    m = re.fullmatch(r"(\d+(?:\.\d+)?)k", tok)
    if m:
        return "num", float(m.group(1)) * 1000
    if tok in _TE_CONTRACT:
        return "num", float(_TE_CONTRACT[tok])
    if tok in _MULT:
        return "mult", float(_MULT[tok])
    if tok in _UNITS:
        return "unit", float(_UNITS[tok])
    for suf in ("లు", "ు"):
        if tok.endswith(suf) and tok[:-len(suf)] in _MULT:
            return "mult", float(_MULT[tok[:-len(suf)]])
    return None


def parse_amount(tokens: list[str]) -> tuple[Optional[float], list[int]]:
    """Find the first money amount in ``tokens``. Returns (rupees, indexes used) or (None, []).

    Understands 500, 2500, 5k, 1.5 lakh, "five hundred", "paanch sau", "ek hazaar do sau", "ఐదు వందలు",
    "rendu veelu", "dhai sau", "sawa sau". Single bare unit words ("do", "ek") are not amounts unless a
    multiplier follows or a money word comes next (so "do log" is not 2 rupees).
    """
    n = len(tokens)
    i = 0
    while i < n:
        t = tokens[i]
        tv = _tok_value(t)
        if tv is None:
            i += 1
            continue
        j, total, cur, used = i, 0.0, 0.0, []
        while j < n:
            v = _tok_value(tokens[j])
            if v is None:
                if tokens[j] in ("and", "aur", "ane", "మరియు") and j + 1 < n and _tok_value(tokens[j + 1]):
                    j += 1
                    continue
                if tokens[j] in ("sawa", "dedh", "dhai", "ढाई", "डेढ़", "డేఢ్") and j + 1 < n:
                    pass
                break
            kind, val = v
            if kind == "mult":
                if val >= 1000:
                    total += (cur or 1) * val
                    cur = 0.0
                else:
                    cur = (cur or 1) * val
            else:
                if kind == "unit" and cur and used and _tok_value(tokens[used[-1]])[0] == "unit" and cur >= 20 and val < 10:  # type: ignore[index]
                    cur += val          # "twenty five"
                elif kind == "unit" and cur and _tok_value(tokens[used[-1]])[0] == "unit" and val >= 10 and cur < 100:  # type: ignore[index]
                    break               # two ten? stop
                elif cur and kind in ("num", "unit") and used and _tok_value(tokens[used[-1]])[0] == "mult" and tokens[used[-1]] in _HUND:  # type: ignore[index]
                    cur += val          # "one hundred fifty"
                elif cur and kind == "num" and used and _tok_value(tokens[used[-1]])[0] in ("num", "unit"):  # type: ignore[index]
                    break
                else:
                    cur += val
            used.append(j)
            j += 1
        value = total + cur
        only_unit = len(used) == 1 and tv[0] == "unit"
        has_money_next = j < n and tokens[j] in MONEY_WORDS
        has_money_prev = i > 0 and tokens[i - 1] in MONEY_WORDS
        if only_unit and not (has_money_next or has_money_prev):
            i += 1
            continue
        if value > 0 and used:
            # fractions: "dhai sau" = 250, "sawa sau" = 125, "dedh sau" = 150, "dedh hazaar" = 1500
            return value, used
        i = j if j > i else i + 1
    return None, []


# ------------------------------------------------------------------ vocabulary (concept -> phrases)
# Each phrase is a space-separated token sequence. Native-script entries also match as a prefix (Telugu / Hindi
# attach suffixes: సాగర్‌కి, బ్యాంక్‌లో). Roman entries match exactly or by close spelling (speech-recognition errors).
VOCAB: dict[str, list[str]] = {
    "TODAY": ["today", "todays", "aaj", "aaj ka", "eeroju", "ee roju", "ivvala", "ivala", "ivaala", "eroju",
              "ఈరోజు", "ఈ రోజు", "ఇవాళ", "ఇవ్వాళ", "आज", "aj"],
    "YESTERDAY": ["yesterday", "yesterdays", "ninna", "ninne", "kal ka", "yday", "నిన్న", "कल", "कल का", "kal"],
    "DAYBEFORE": ["day before yesterday", "parson", "parsoon", "monna", "మొన్న", "परसों"],
    "WEEK": ["week", "weeks", "hafte", "hafta", "haftey", "vaaram", "varam", "vaaramlo", "వారం", "వారంలో",
             "హఫ్తా", "हफ्ते", "हफ्ता", "सप्ताह", "weekly"],
    "MONTH": ["month", "months", "mahine", "mahina", "mahinay", "maheene", "mahinelo", "nela", "nelalo", "nelaku",
              "నెల", "నెలలో", "మంత్", "మహీనా", "महीने", "महीना", "मंथ", "monthly"],
    "YEAR": ["year", "saal", "sal", "varsham", "samvatsaram", "సంవత్సరం", "ఏడాది", "साल", "वर्ष"],
    "THIS": ["this", "ee", "ఈ", "is", "iss", "इस", "current", "e"],
    "LAST": ["last", "previous", "prev", "pichle", "pichhle", "pichla", "pichli", "gata", "gatha", "గత", "पिछले",
             "पिछला", "पिछली", "pichale"],
    "HOWMUCH": ["how much", "how many", "entha", "enta", "ఎంత", "kitna", "kitne", "kitni", "कितना", "कितने",
                "कितनी", "total", "tottal", "ఎంతెంత"],
    "SPEND": ["spend", "spent", "spending", "expense", "expenses", "kharcha", "kharch", "kharchu", "kharchulu",
              "kharchupettanu", "karchu", "kharche", "kharchaa", "ఖర్చు", "ఖర్చులు", "ఖర్చుపెట్టాను",
              "खर्च", "खर्चा", "खर्चे", "spendings", "spendu", "spnd"],
    "RECV": ["received", "receive", "got", "get", "income", "earned", "earn", "credited", "credit", "came in", "came into", "come in", "aaya", "aaye", "mila",
             "mile", "milaa", "vachindi", "vachayi", "vachaayi", "vachindhi", "vacchindi", "vachina", "వచ్చింది",
             "వచ్చాయి", "వచ్చిన", "आया", "आए", "मिले", "मिला", "मिली", "kamai", "कमाई", "aamdani", "ఆదాయం",
             "jama", "recieved", "recived", "receved", "receive", "ayindi"],
    "PAYOUT": ["paid", "bought", "pay", "paying", "gave", "give", "sent", "send", "transferred", "transfer", "gaya", "gayi", "gaye", "vellindi", "poyindi", "pay kiya", "pay kiye", "pay chesanu", "pay chesa", "ichanu",
               "ichaanu", "ichchanu", "pampanu", "pampinchanu", "kattanu", "diye", "diya", "diyaa", "bheje",
               "bheja", "bhejaa", "ఇచ్చాను", "పంపాను", "పంపించాను", "కట్టాను", "दिए", "दिये", "दिया", "भेजे",
               "भेजा", "chukaya", "चुकाया", "chellinchanu", "చెల్లించాను", "dediya", "de diye", "paid kiya"],
    "GIVE3": ["ichadu", "ichhadu", "ichindi", "icharu", "pampinchadu", "pampinchindi", "pampadu", "pampincharu",
              "vesadu", "vesindi", "ఇచ్చాడు", "ఇచ్చింది", "ఇచ్చారు", "పంపించాడు", "పంపాడు", "పంపింది",
              "పంపించింది", "వేశాడు", "vesaadu", "pampinchaadu", "ichaadu"],
    "OWE": ["owe", "owes", "owed", "baki", "baaki", "bakaya", "బాకీ", "బాకి", "ravali", "రావాలి", "udhar",
            "udhaar", "ఉద్దెర", "उधार", "बकाया", "dena", "lena", "देना", "लेना", "dega", "degi", "denge", "देने", "dene", "have to pay", "need to pay", "has to pay", "will pay", "ivvali", "ఇవ్వాలి", "dues", "due",
            "pending", "outstanding", "credit", "payable", "receivable", "karz", "कर्ज", "appu", "అప్పు", "lene", "लेने", "मिलने", "मिलना", "बाकी", "రావాల్సిన", "ఇవ్వాల్సిన"],
    "WHO": ["who", "kiska", "किसका", "evariki", "evarikini", "kaun", "kon", "evaru", "evaranna", "ఎవరు", "కౌన్", "कौन", "kisko", "kiske", "kis", "whom",
            "ఎవరికి", "किसको", "किसके", "kaun kaun", "who all"],
    "ME": ["me", "my", "mine", "mujhe", "muje", "mera", "meri", "mere", "naku", "naaku", "naa", "nenu", "nannu",
           "nakku", "నాకు", "నా", "నేను", "నన్ను", "मुझे", "मेरा", "मेरी", "मेरे", "मैं", "मैंने", "maine", "main",
           "mainey", "i", "mujhse", "mereko", "meko"],
    "TO": ["to", "ko", "ki", "ku", "కి", "కు", "को", "ke", "kosam", "కోసం", "के"],
    "FROM": ["from", "se", "nunchi", "nundi", "nunchi", "నుంచి", "నుండి", "से", "ninchi"],
    "NE": ["ne", "ने"],
    "AND": ["and", "aur", "mariyu", "ఇంకా", "और", "inka", "plus", "also", "ane"],
    "SHOW": ["show", "display", "see", "view", "chupinchu", "choopinchu", "చూపించు", "చూపు", "dikhao",
             "dikha", "dikhana", "दिखाओ", "दिखाएं", "दिखा", "chupinchandi", "చూపించండి", "dekho"],
    "OPEN": ["open", "go to", "goto", "take me to", "teruvu", "tiruvu", "తెరువు", "తెరవండి", "ఓపెన్", "kholo",
             "khol", "खोलो", "खोलें", "ओपन", "kholna", "le chalo", "ले चलो"],
    "ADD": ["add", "record", "note", "enter", "create", "put", "save", "jodo", "joddo", "jod do", "add karo",
            "cheyyi", "cheyandi", "వ్రాయి", "రాయి", "రాయండి", "likho", "likh do", "लिखो", "जोड़ो", "జోడించు",
            "chey", "pettu", "peyyi", "make"],
    "DELETE": ["delete", "remove", "erase", "cancel", "hatao", "hata do", "delete karo", "తీసేయి", "తొలగించు",
               "తీసివేయి", "हटाओ", "हटा दो", "मिटाओ", "mitao", "teesey", "tiseyi", "tolagimchu"],
    "CHANGE": ["kar do", "kardo", "kar de", "ga marchu", "ga chey", "change", "correct", "edit", "fix", "update", "modify", "badlo", "badal", "बदलो", "सुधारो",
               "marchu", "మార్చు", "మార్చండి", "sudharo", "set", "make it"],
    "RENAME": ["rename", "peru marchu", "పేరు మార్చు", "naam badlo", "नाम बदलो"],
    "REPAY": ["repaid", "repay", "returned", "return", "settled", "settle", "wapas", "vapas", "वापस", "लौटाया",
              "लौटा", "tirigi", "తిరిగి", "thirigi", "chukta", "चुकता", "repayment", "paid back", "back"],
    "REMIND": ["remind", "रिमाइंडर", "रीमाइंडर", "remainder", "reminder", "yaad", "याद", "gurtu", "గుర్తు", "reminders", "ping"],
    "OVERDUE": ["overdue", "late", "expired", "delay", "delayed", "cross", "దాటింది", "लेट", "देर"],
    "LAST_TX": ["last payment", "last transaction", "latest payment", "last one", "previous payment",
                "aakhri payment", "chivari payment", "చివరి పేమెంట్", "आखिरी पेमेंट", "last wala", "that payment",
                "this payment", "ఈ పేమెంట్", "ye payment", "यह पेमेंट", "ee payment", "latest", "recent payment"],
    "SAVE": ["save", "saved"],
    "SAVINGS": ["savings", "saving", "bachat", "bachaya", "బచత్", "ఆదా", "बचत", "बचाया", "bachaye",
                "migilindi", "మిగిలింది", "bacha", "बचे", "left"],
    "COMPARE": ["compare", "comparison", "vs", "versus", "compared", "tulana", "పోల్చు", "तुलना", "compare karo"],
    "REPORT": ["report", "reports", "rapot", "రిపోర్ట్", "రిపోర్టు", "रिपोर्ट", "statement", "summary"],
    "DOWNLOAD": ["download", "pdf", "export", "excel", "csv", "డౌన్లోడ్", "डाउनलोड", "save as", "share"],
    "GENERATE": ["generate", "create report", "banao", "बनाओ", "తయారు", "cheyyi report", "make report", "prepare"],
    "WHERE": ["where", "kahan", "kidhar", "ekkada", "ఎక్కడ", "कहाँ", "कहां", "breakdown", "split up"],
    "GO": ["go", "goes", "going", "jaata", "jata", "jaa", "jaata hai", "vellipothundi", "వెళ్తుంది", "जाता", "जाते"],
    "REVIEW": ["review", "reviews", "unchecked", "rivyu", "రివ్యూ", "रिव्यू", "check", "checking", "checked", "verify", "confirm"],
    "UNKNOWN": ["unknown", "unidentified", "identify", "evaridi", "ఎవరిది",
                "teliyani", "తెలియని", "anjaan", "अनजान", "pata nahi", "unknown payment", "mystery", "strange"],
    "NEED": ["need", "needs", "needed", "pending", "remaining", "baaki", "cheyali", "చేయాలి", "karna", "karni",
             "chahiye", "चाहिए", "करना", "ఉన్నాయి", "unnayi", "hai", "hain"],
    "PRIVACY": ["privacy", "private", "hide", "hidden", "prives", "ప్రైవసీ", "గోప్యత", "प्राइवेसी", "गोपनीयता",
                "chhupao", "छुपाओ", "dachu", "దాచు"],
    "ON": ["on", "enable", "turn on", "switch on", "start", "chalu", "chaalu", "pettu", "ఆన్", "చాలు", "ऑन", "चालू",
           "शुरू", "laga do", "laga", "activate"],
    "OFF": ["off", "disable", "turn off", "switch off", "band", "bandh", "teeyi", "tiseyi", "ఆఫ్", "తీసేయి", "ऑफ",
            "बंद", "hatao", "deactivate", "stop"],
    "LANGUAGE": ["language", "bhasha", "bhaasha", "basha", "భాష", "भाषा", "lang"],
    "SPEAK": ["speak", "talk", "reply", "answer", "matladu", "matlaadu", "maatlaadu", "bolo", "baat karo",
              "మాట్లాడు", "మాట్లాడండి", "बोलो", "बात करो", "in"],
    "TRACKING": ["tracking", "track", "sms", "capture", "tracker", "ట్రాకింగ్", "ट्रैकिंग", "trackinglo"],
    "EXPLAIN": ["explain", "meaning", "mean", "means", "work", "works", "how does", "how do", "kaise kaam",
                "ela panichestundi", "ఎలా పనిచేస్తుంది", "कैसे काम", "ante enti", "అంటే ఏంటి", "kya hai", "क्या है",
                "samjhao", "समझाओ", "vivarinchu", "వివరించు", "explain cheyyi", "tell me about"],
    "SPLIT": ["split", "divide", "share", "equally", "each", "per head", "banto", "baant", "बांटो", "बाँटो",
              "panchu", "పంచు", "panchandi", "పంచండి", "bata", "halves", "half"],
    "PEOPLE_WORD": ["people", "persons", "contacts", "friends", "manushulu", "log", "మనుషులు", "వ్యక్తులు", "लोग",
                    "लोगों"],
    "HISTORY": ["history", "chitta", "all payments", "timeline", "charitra", "చరిత్ర", "इतिहास", "itihas",
                "payments of", "transactions of", "lenden"],
    "ACCOUNT": ["bank", "account", "acc", "a/c", "banku", "బ్యాంక్", "బ్యాంకు", "खाता", "बैंक", "bank wale",
                "అకౌంట్", "अकाउंट"],
    "PAYMENTS": ["payments", "payment", "transactions", "transaction", "txns", "txn", "lenden", "chellimpulu",
                 "చెల్లింపులు", "లావాదేవీలు", "लेनदेन", "पेमेंट्स", "पेमेंट", "భుగతాన్", "भुगतान", "పేమెంట్స్",
                 "పేమెంట్", "entries", "entry", "list", "records"],
    "CASH": ["cash", "nagadu", "nakad", "naqad", "నగదు", "క్యాష్", "नकद", "कैश", "kaash", "cashe"],
    "RS": sorted(MONEY_WORDS),
    "WEEKDAY_MON": ["monday", "mon", "somvar", "somavaram", "సోమవారం", "सोमवार"],
    "WEEKDAY_TUE": ["tuesday", "tue", "tues", "mangalvar", "mangalavaram", "మంగళవారం", "मंगलवार"],
    "WEEKDAY_WED": ["wednesday", "wed", "budhvar", "budhavaram", "బుధవారం", "बुधवार"],
    "WEEKDAY_THU": ["thursday", "thu", "thurs", "guruvar", "veersthavar", "guruvaram", "గురువారం", "गुरुवार"],
    "WEEKDAY_FRI": ["friday", "fri", "shukravar", "shukravaram", "శుక్రవారం", "शुक्रवार"],
    "WEEKDAY_SAT": ["saturday", "sat", "shanivar", "shanivaram", "శనివారం", "शनिवार"],
    "WEEKDAY_SUN": ["sunday", "sun", "ravivar", "aadivaram", "ఆదివారం", "रविवार", "itwar", "इतवार"],
}

MONTH_NAMES = {"january": 1, "jan": 1, "february": 2, "feb": 2, "march": 3, "mar": 3, "april": 4, "apr": 4,
               "may": 5, "june": 6, "jun": 6, "july": 7, "jul": 7, "august": 8, "aug": 8, "september": 9,
               "sep": 9, "sept": 9, "october": 10, "oct": 10, "november": 11, "nov": 11, "december": 12, "dec": 12,
               "disambar": 12, "janvari": 1, "ఫిబ్రవరి": 2, "డిసెంబర్": 12, "जनवरी": 1, "दिसंबर": 12, "नवंबर": 11,
               "అక్టోబర్": 10, "నవంబర్": 11, "జనవరి": 1, "फरवरी": 2, "अक्टूबर": 10}

# Words that are not names, labels or purposes (so what is left over can be a name / purpose).
STOPWORDS = {"new", "ga", "gaa", "as", "between", "upi", "through", "via", "the", "a", "an", "of", "on", "in", "at", "for", "is", "are", "was", "were", "be", "it", "that", "do",
             "did", "does", "have", "has", "had", "please", "pls", "plz", "can", "you", "could", "will", "would",
             "tell", "maya", "hey", "ok", "okay", "hi", "hello", "all", "any", "some", "by", "with", "than", "then",
             "ah", "um", "uh", "na", "ra", "enti", "hai", "hain", "tha", "thi", "kya", "ka", "ki", "ke", "ko", "ho",
             "hua", "hui", "kiya", "kiye", "chesanu", "chesa", "chesaanu", "chesaru", "chesi", "ni", "ni", "ni",
             "lo", "ki", "ku", "tho", "toh", "to", "bhi", "mein", "me", "pe", "par", "mein", "lo", "ni", "ni",
             "మరి", "ఏంటి", "చెప్పు", "చెప్పండి", "बताओ", "बताइए", "batao", "bataiye", "cheppu", "cheppandi", "tell",
             "ఉన్నాయి", "ఉంది", "है", "हैं", "था", "में", "का", "की", "के", "को", "ने", "pls", "kindly", "just",
             "now", "only", "total", "overall", "amount", "money", "paisa", "paise", "dabbu", "dabbulu", "paisalu",
             "డబ్బు", "డబ్బులు", "पैसा", "पैसे", "पैसों", "my", "mera", "meri", "mere", "naa", "nenu", "i", "to",
             "got", "get", "got", "did", "done", "one", "ones", "and", "also", "me", "give", "from", "se",
             "than", "very", "so", "oka", "ee", "e", "ah", "chey", "cheyi", "cheyyi", "karo", "kar", "do", "de",
             "dena", "chahiye", "wala", "wali", "wale", "vaadu", "vadu", "అతను", "గురించి", "about", "regarding",
             "ante", "emi", "emiti", "ela", "kaise", "क्या", "कैसे", "ఎలా", "ఏమిటి"}

CATEGORY_ALIASES: dict[str, list[str]] = {
    "Food": ["food", "khane", "खाने", "tindiki", "తిండికి", "fuud", "foood", "khana", "khaana", "bhojan", "bhojanam", "tindi", "restaurant", "hotel", "swiggy", "zomato",
             "meals", "lunch", "dinner", "breakfast", "snacks", "tiffin", "ఫుడ్", "తిండి", "భోజనం", "खाना", "भोजन",
             "biryani", "chai", "tea", "coffee", "dining", "eating", "khane", "khana-pina"],
    "Groceries": ["groceries", "grocery", "kirana", "vegetables", "sabzi", "kuragayalu", "milk", "doodh", "pal",
                  "provisions", "సరుకులు", "కూరగాయలు", "కూరగాయ", "किराना", "सब्जी", "सब्ज़ी", "ration", "rice", "biyyam"],
    "Petrol": ["petrol", "fuel", "diesel", "gas", "పెట్రోల్", "पेट्रोल", "bunk"],
    "Rent": ["rent", "kiraya", "kiraaya", "అద్దె", "किराया", "addhe", "house rent"],
    "Bills": ["bill", "bills", "electricity", "current", "recharge", "wifi", "broadband", "gas bill", "water bill",
              "emi", "బిల్లు", "బిల్లులు", "बिल", "बिजली", "phone bill"],
    "Travel": ["travel", "trip", "bus", "train", "flight", "cab", "uber", "ola", "auto", "taxi", "ticket", "yatra",
               "ప్రయాణం", "यात्रा", "safar", "सफर", "metro"],
    "Health": ["health", "medicine", "medicines", "medical", "doctor", "hospital", "dawa", "davai", "dava", "tablets",
               "మందులు", "ఆసుపత్రి", "दवा", "दवाई", "अस्पताल", "pharmacy", "clinic"],
    "Education": ["education", "fees", "fee", "school", "college", "tuition", "books", "చదువు", "ఫీజు", "पढ़ाई",
                  "फीस", "course", "exam"],
    "Entertainment": ["entertainment", "movie", "movies", "cinema", "netflix", "game", "games", "ott", "సినిమా",
                      "फिल्म", "film", "party", "outing"],
    "Shopping": ["clothes", "clothing", "dress", "shoes", "mall", "amazon", "flipkart", "myntra", "బట్టలు", "कपड़े",
                 "kapde", "battalu"],
    "Gift": ["gift", "gifts", "present", "birthday", "bahumati", "బహుమతి", "तोहफा", "uphaar"],
    "Salary": ["salary", "jeetham", "jithamu", "జీతం", "तनख्वाह", "वेतन", "pay slip", "payslip"],
}

BANKS: dict[str, list[str]] = {
    "union": ["union", "yoona", "yunion", "youn", "yunian", "union bank", "uboi", "యూనియన్", "यूनियन", "యూనీయన్"],
    "sbi": ["sbi", "state bank", "esbi", "ఎస్బీఐ", "एसबीआई", "sbi bank"],
    "hdfc": ["hdfc", "hd fc", "ఎచ్డీఎఫ్సీ", "एचडीएफसी", "hdfc bank"],
    "icici": ["icici", "ఐసీఐసీఐ", "आईसीआईसीआई"],
    "axis": ["axis", "ఆక్సిస్", "एक्सिस", "axis bank"],
    "canara": ["canara", "kenara", "కెనరా", "केनरा"],
    "pnb": ["pnb", "punjab national", "పీఎన్బీ", "पीएनबी"],
    "bob": ["bob", "baroda", "bank of baroda", "బరోడా", "बड़ौदा"],
    "kotak": ["kotak", "కోటక్", "कोटक"],
    "idfc": ["idfc"], "yes": ["yes bank"], "indian": ["indian bank"],
}
APPS: dict[str, list[str]] = {
    "phonepe": ["phonepe", "phone pe", "phonepay", "phone pay", "పోన్పే", "ఫోన్పే", "फोनपे", "फ़ोनपे",
                "ఫోన్ పే", "फोन पे", "phonpe", "fonepe", "phonepey"],
    "gpay": ["gpay", "google pay", "googlepay", "g pay", "gepay", "జీపే", "गूगल पे", "जीपे", "గూగుల్ పే", "gpe",
             "gpey", "google pe"],
    "paytm": ["paytm", "pay tm", "paytam", "పేటీఎం", "पेटीएम", "paytem"],
    "cash": ["cash"],
}
