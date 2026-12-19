"""Builds Backend/tests/fixtures/maya_corpus.json (the Maya regression corpus).

Run:  python scripts/maya_corpus_gen.py     (from Backend/)

Every row is a human-written utterance with the EXPECTED result (intent, tool, args or a clarification). The
expectations are written from the meaning of the sentence, not copied from the parser's output.
`lang`: en | te | hi | mix (mixed, English letters or native script). `noisy: true` marks realistic speech-recognition
errors (wrong spelling, split words, dropped endings). `local: true` = the phone's local router (TypeScript) must
also handle it without the network. Fixed "today" is 2026-12-19 (a Saturday); people known to the user:
Sagar, Ravi, Priya, Ramesh Kumar, Ramesh Naidu, Anil, Lakshmi, Suresh, Kiran.
"""
import json
import os

TODAY = "2026-12-19"
PEOPLE = ["Sagar", "Ravi", "Priya", "Ramesh Kumar", "Ramesh Naidu", "Anil", "Lakshmi", "Suresh", "Kiran"]
T, Y = "2026-12-19", "2026-12-18"
MS, ME = "2026-12-01", "2026-12-19"
LMS, LME = "2026-11-01", "2026-11-30"
WS = "2026-12-14"
LWS, LWE = "2026-12-07", "2026-12-13"

rows = []


def add(lang, text, intent, tool=None, args=None, clarify=None, noisy=False, local=False):
    e = {"intent": intent, "tool": tool, "args": args or {}}
    if clarify:
        e["clarify"] = clarify
    r = {"lang": lang, "text": text, "expect": e}
    if noisy:
        r["noisy"] = True
    if local and not (intent == "add_cash" and "person_name" in (args or {})):
        r["local"] = True  # the phone handles cash records only when no person is involved (see router.ts)
    rows.append(r)


def spend(lang, text, f, to, **kw):
    add(lang, text, "spend_total", "get_totals", {"from": f, "to": to}, **kw)


# ---------------- spend totals ----------------
for tx in ["how much did I spend today", "what is my spending today", "today's expenses", "total spend today",
           "how much have i spent today"]:
    spend("en", tx, T, T, local=tx.startswith("how much did"))
for tx in ["how much did I spend yesterday", "yesterday's spending", "what did I spend yesterday"]:
    spend("en", tx, Y, Y, local=tx.startswith("how much did"))
for tx in ["how much did I spend this month", "this month spending", "total expenses this month",
           "how much have I spent this month"]:
    spend("en", tx, MS, ME, local=tx.startswith("how much did"))
spend("en", "how much did I spend last month", LMS, LME)
spend("en", "last month's expenses", LMS, LME)
spend("en", "how much did I spend this week", WS, T)
spend("en", "spending last week", LWS, LWE)
spend("en", "how much did I spend on december 12", "2026-12-12", "2026-12-12")
spend("en", "how much did I spend last tuesday", "2026-12-15", "2026-12-15")
spend("en", "what did I spend between december 1 and december 10", "2026-12-01", "2026-12-10")
spend("en", "expenses in the last 7 days", "2026-12-13", T)
spend("en", "how much did I spend this year", "2026-01-01", T)
spend("en", "spending day before yesterday", "2026-12-17", "2026-12-17")
spend("te", "ఈరోజు ఎంత ఖర్చు చేశాను", T, T)
spend("te", "ఈరోజు ఖర్చు ఎంత", T, T)
spend("te", "నిన్న ఎంత ఖర్చు అయింది", Y, Y)
spend("te", "ఈ నెల ఎంత ఖర్చు", MS, ME)
spend("te", "ee nela entha kharchu chesanu", MS, ME)
spend("te", "eeroju entha kharchu", T, T)
spend("te", "ninna entha kharchu ayyindi", Y, Y)
spend("te", "gata nela entha kharchu chesanu", LMS, LME)
spend("te", "ee vaaram entha kharchu", WS, T)
spend("te", "మొన్న ఎంత ఖర్చు", "2026-12-17", "2026-12-17")
spend("hi", "आज कितना खर्च हुआ", T, T)
spend("hi", "कल कितना खर्चा हुआ", Y, Y)
spend("hi", "इस महीने कितना खर्च किया", MS, ME)
spend("hi", "is mahine kitna kharcha hua", MS, ME)
spend("hi", "aaj kitna kharch kiya", T, T)
spend("hi", "pichle mahine kitna kharcha hua", LMS, LME)
spend("hi", "is hafte kitna kharcha hua", WS, T)
spend("hi", "pichle 7 din ka kharcha", "2026-12-13", T)
spend("hi", "परसों कितना खर्च हुआ", "2026-12-17", "2026-12-17")
spend("mix", "aaj ka total kharcha bata", T, T)
spend("mix", "today entha kharchu", T, T)
spend("mix", "this month kitna spend hua", MS, ME)
spend("mix", "ee month entha spend chesanu", MS, ME)
spend("mix", "yesterday ka kharcha", Y, Y)
spend("en", "how much did i spent today", T, T, noisy=True)
spend("en", "how mush did i spend yesturday", Y, Y, noisy=True)
spend("te", "ivvala entha kharchu chesa", T, T, noisy=True)
spend("hi", "aj kitna kharcha hua", T, T, noisy=True)
spend("hi", "is mahine ka kharch kitna hai", MS, ME, noisy=True)
spend("te", "ee nelalo kharchulu entha", MS, ME, noisy=True)

# ---------------- received totals ----------------
def recv(lang, text, f, to, **kw):
    add(lang, text, "received_total", "get_totals", {"from": f, "to": to}, **kw)


recv("en", "how much did I receive today", T, T)
recv("en", "how much money came in this month", MS, ME)
recv("en", "total income this month", MS, ME)
recv("en", "what did I receive yesterday", Y, Y)
recv("en", "money received last month", LMS, LME)
recv("en", "how much did I earn this week", WS, T)
recv("te", "ఈరోజు ఎంత వచ్చింది", T, T)
recv("te", "ee nela entha vachindi", MS, ME)
recv("te", "ninna entha dabbulu vachayi", Y, Y)
recv("te", "ee vaaram entha vachindi", WS, T)
recv("hi", "आज कितने पैसे आए", T, T)
recv("hi", "is mahine kitna mila", MS, ME)
recv("hi", "kal kitna paisa aaya", Y, Y)
recv("hi", "इस महीने कितनी कमाई हुई", MS, ME)
recv("mix", "today entha vachindi", T, T)
recv("mix", "this month kitna received hua", MS, ME)
recv("en", "how much did i recieved today", T, T, noisy=True)
recv("te", "eeroju entha vachindhi", T, T, noisy=True)
recv("hi", "aaj kitna aaya", T, T, noisy=True)

# ---------------- savings ----------------
for lg, tx, f, to in [("en", "how much did I save this month", MS, ME), ("en", "what are my savings this month", MS, ME),
                      ("hi", "is mahine kitni bachat hui", MS, ME), ("hi", "इस महीने कितनी बचत हुई", MS, ME),
                      ("te", "ee nela entha migilindi", MS, ME), ("mix", "this month savings entha", MS, ME),
                      ("en", "savings last month", LMS, LME), ("hi", "pichle mahine kitna bachaya", LMS, LME)]:
    add(lg, tx, "savings", "get_totals", {"from": f, "to": to})

# ---------------- where does money go / category ----------------
for lg, tx, f, to in [("en", "where does my money go", MS, ME), ("en", "where did my money go this month", MS, ME),
                      ("en", "spending by category", MS, ME), ("en", "show category breakdown last month", LMS, LME),
                      ("hi", "mera paisa kahan jaata hai", MS, ME), ("hi", "पैसा कहाँ जाता है इस महीने", MS, ME),
                      ("te", "naa dabbu ekkada vellipothundi", MS, ME), ("mix", "paisa kidhar jata hai this month", MS, ME),
                      ("te", "నా డబ్బు ఎక్కడ వెళ్తుంది", MS, ME)]:
    add(lg, tx, "spend_by_category", "spend_by_category", {"from": f, "to": to})
cat = lambda lg, tx, c, f, to, **kw: add(lg, tx, "category_spend", "query_transactions",  # noqa: E731
                                          {"category": c, "direction": "out", "from": f, "to": to}, **kw)
cat("en", "how much did I spend on food this month", "Food", MS, ME)
cat("en", "food spending this month", "Food", MS, ME)
cat("en", "how much on groceries last month", "Groceries", LMS, LME)
cat("en", "how much did I spend on petrol this week", "Petrol", WS, T)
cat("en", "medicine expenses this month", "Health", MS, ME)
cat("en", "how much did I pay for rent this month", "Rent", MS, ME)
cat("en", "travel spending this month", "Travel", MS, ME)
cat("hi", "is mahine khane pe kitna kharcha hua", "Food", MS, ME)
cat("hi", "खाने पर इस महीने कितना खर्च हुआ", "Food", MS, ME)
cat("hi", "petrol pe kitna kharcha hua is mahine", "Petrol", MS, ME)
cat("hi", "kiraya kitna gaya is mahine", "Rent", MS, ME)
cat("hi", "dawa ka kharcha kitna hai is mahine", "Health", MS, ME)
cat("te", "ee nela food ki entha kharchu", "Food", MS, ME)
cat("te", "ఈ నెల తిండికి ఎంత ఖర్చు", "Food", MS, ME)
cat("te", "petrol ki entha kharchu ayyindi ee nela", "Petrol", MS, ME)
cat("te", "ee nela kuragayalu entha kharchu", "Groceries", MS, ME)
cat("mix", "food pe kitna spend hua this month", "Food", MS, ME)
cat("mix", "petrol entha spend chesanu ee month", "Petrol", MS, ME)
cat("en", "how much on fuud this month", "Food", MS, ME, noisy=True)
cat("hi", "khane pe kitna kharch hua is mahine", "Food", MS, ME, noisy=True)

# ---------------- bank / app filters ----------------
def flt(lg, text, args, intent="filtered_total", **kw):
    add(lg, text, intent, "query_transactions", args, **kw)


flt("en", "how much did I spend from union bank this month", {"account": "union", "direction": "out", "from": MS, "to": ME})
flt("en", "show union bank payments", {"account": "union"}, "list_payments")
flt("en", "only union bank payments this month", {"account": "union", "from": MS, "to": ME}, "list_payments")
flt("en", "show phonepe payments last week", {"app": "phonepe", "from": LWS, "to": LWE}, "list_payments")
flt("en", "gpay payments today", {"app": "gpay", "from": T, "to": T}, "list_payments")
flt("en", "how much did I pay through paytm this month", {"app": "paytm", "direction": "out", "from": MS, "to": ME})
flt("en", "money received in sbi this month", {"account": "sbi", "direction": "in", "from": MS, "to": ME})
flt("en", "show hdfc transactions", {"account": "hdfc"}, "list_payments")
flt("en", "how much came into union bank today", {"account": "union", "direction": "in", "from": T, "to": T})
flt("hi", "union bank ke payments dikhao", {"account": "union"}, "list_payments")
flt("hi", "यूनियन बैंक से इस महीने कितना खर्च हुआ", {"account": "union", "direction": "out", "from": MS, "to": ME})
flt("hi", "phone pe se aaj kitna gaya", {"app": "phonepe", "direction": "out", "from": T, "to": T}, noisy=True)
flt("hi", "gpay se is mahine kitna kharcha hua", {"app": "gpay", "direction": "out", "from": MS, "to": ME})
flt("te", "union bank payments chupinchu", {"account": "union"}, "list_payments")
flt("te", "యూనియన్ బ్యాంక్ చెల్లింపులు చూపించు", {"account": "union"}, "list_payments")
flt("te", "ee nela phonepe lo entha kharchu", {"app": "phonepe", "direction": "out", "from": MS, "to": ME})
flt("te", "ఈ నెల గూగుల్ పే లో ఎంత ఖర్చు", {"app": "gpay", "direction": "out", "from": MS, "to": ME})
flt("mix", "union bank lo ee nela entha vachindi", {"account": "union", "direction": "in", "from": MS, "to": ME})
flt("mix", "yoona bank payments dikhao", {"account": "union"}, "list_payments", noisy=True)
flt("en", "show yunion bank payments", {"account": "union"}, "list_payments", noisy=True)
flt("en", "phone pay payments this month", {"app": "phonepe", "from": MS, "to": ME}, "list_payments", noisy=True)
flt("mix", "gepay payments chupinchu", {"app": "gpay"}, "list_payments", noisy=True)
flt("en", "show payments received this week", {"direction": "in", "from": WS, "to": T}, "list_payments")
flt("en", "show my expenses yesterday", {"direction": "out", "from": Y, "to": Y}, "list_payments")
flt("hi", "kal ke payments dikhao", {"from": Y, "to": Y}, "list_payments")
flt("te", "ninna payments chupinchu", {"from": Y, "to": Y}, "list_payments")

# ---------------- people totals / history ----------------
def ptot(lg, text, name, **kw):
    add(lg, text, "person_total", "person_summary", {"name": name}, **kw)


ptot("en", "how much did I send to Sagar", "Sagar")
ptot("en", "how much did Sagar send me", "Sagar")
ptot("en", "how much did I receive from Ravi", "Ravi")
ptot("en", "how much have I paid Priya", "Priya")
ptot("en", "how much did sagar bhai give me", "Sagar")
ptot("en", "how much did I give to Lakshmi", "Lakshmi")
ptot("hi", "Sagar ko kitna diya", "Sagar")
ptot("hi", "सागर को कितने पैसे दिए", "Sagar")
ptot("hi", "Ravi se kitna mila", "Ravi")
ptot("hi", "रवि ने मुझे कितना भेजा", "Ravi")
ptot("hi", "Priya ne kitne paise bheje", "Priya")
ptot("te", "Sagar ki entha pampanu", "Sagar")
ptot("te", "సాగర్ కి ఎంత ఇచ్చాను", "Sagar")
ptot("te", "Ravi naku entha pampinchadu", "Ravi")
ptot("te", "రవి నాకు ఎంత పంపించాడు", "Ravi")
ptot("te", "Lakshmi ki entha ichanu", "Lakshmi")
ptot("mix", "sagar anna ko kitna bheja", "Sagar")
ptot("mix", "Suresh ki kitna diya", "Suresh")
ptot("en", "how much did i send to saagar", "Sagar", noisy=True)
ptot("hi", "sagar ko kitne paise diye", "Sagar", noisy=True)
ptot("te", "sagar ki entha pampinchanu", "Sagar", noisy=True)
ptot("hi", "रामेश कुमार को कितना दिया", "Ramesh Kumar", noisy=True)
ptot("en", "how much did I pay Ramesh Kumar", "Ramesh Kumar")
ptot("en", "how much did I pay Ramesh Naidu", "Ramesh Naidu")
ptot("hi", "सुरेश को कितना दिया", "Suresh")
ptot("te", "కిరణ్ కి ఎంత ఇచ్చాను", "Kiran")
ptot("te", "ప్రియ నాకు ఎంత పంపించింది", "Priya")
ptot("hi", "अनिल से कितना मिला", "Anil")
for lg, tx, n in [("en", "show Sagar's payments", "Sagar"), ("en", "Sagar history", "Sagar"),
                  ("en", "show all payments with Ravi", "Ravi"), ("hi", "Sagar ki history dikhao", "Sagar"),
                  ("hi", "रवि के पेमेंट्स दिखाओ", "Ravi"), ("te", "Sagar payments chupinchu", "Sagar"),
                  ("te", "సాగర్ చెల్లింపులు చూపించు", "Sagar"), ("mix", "Priya ke payments chupinchu", "Priya"),
                  ("en", "show payments to Kiran this month", "Kiran")]:
    a = {"person": n}
    if "this month" in tx:
        a.update({"from": MS, "to": ME})
    add(lg, tx, "person_history", "query_transactions", a)

# ---------------- who owes / dues ----------------
for lg, tx, a in [("en", "who owes me money", {"state": "open", "direction": "receivable"}),
                  ("en", "who owes me", {"state": "open", "direction": "receivable"}),
                  ("en", "whom do I owe", {"state": "open", "direction": "payable"}),
                  ("en", "who do i owe money to", {"state": "open", "direction": "payable"}),
                  ("en", "what dues are pending", {"state": "open"}),
                  ("en", "show overdue dues", {"state": "open", "due": "overdue"}),
                  ("en", "who is overdue", {"state": "open", "due": "overdue", "direction": "receivable"}),
                  ("en", "dues this week", {"state": "open", "due": "this_week"}),
                  ("en", "money due this week", {"state": "open", "due": "this_week"}),
                  ("hi", "mujhe kaun paisa dega", {"state": "open", "direction": "receivable"}),
                  ("hi", "kisko paise dena hai", {"state": "open", "direction": "payable"}),
                  ("hi", "किसको पैसे देने हैं", {"state": "open", "direction": "payable"}),
                  ("hi", "mera udhar kis kis ke paas hai", {"state": "open", "direction": "receivable"}),
                  ("hi", "is hafte kiska udhar dena hai", {"state": "open", "due": "this_week", "direction": "payable"}),
                  ("hi", "लेट कौन सा उधार है", {"state": "open", "due": "overdue", "direction": "receivable"}),
                  ("te", "naku evaru baaki undi", {"state": "open", "direction": "receivable"}),
                  ("te", "నాకు ఎవరు బాకీ", {"state": "open", "direction": "receivable"}),
                  ("te", "nenu evariki ivvali", {"state": "open", "direction": "payable"}),
                  ("te", "ఎవరికి ఇవ్వాలి", {"state": "open", "direction": "payable"}),
                  ("te", "ee vaaram evaru ivvali", {"state": "open", "due": "this_week", "direction": "receivable"}),
                  ("mix", "kaun kaun baki hai mujhe", {"state": "open", "direction": "receivable"}),
                  ("mix", "overdue evaru", {"state": "open", "due": "overdue", "direction": "receivable"}),
                  ("en", "who owes me moni", {"state": "open", "direction": "receivable"}),
                  ("hi", "baki kiska hai", {"state": "open", "direction": "receivable"})]:
    add(lg, tx, "who_owes", "who_owes", a, noisy=tx.endswith("moni"))

# ---------------- add cash / income (record) ----------------
def cash(lg, text, args, **kw):
    add(lg, text, "add_cash", "propose_cash_transaction", args, **kw)


cash("en", "I paid 200 cash for vegetables", {"amount_rupees": 200, "direction": "out", "purpose": "vegetables"}, local=True)
cash("en", "add 500 for food", {"amount_rupees": 500, "direction": "out", "purpose": "food"})
cash("en", "add expense 150 for petrol", {"amount_rupees": 150, "direction": "out", "purpose": "petrol"})
cash("en", "I spent 300 on groceries today", {"amount_rupees": 300, "direction": "out", "purpose": "groceries", "date": T})
cash("en", "paid 1500 cash for rent", {"amount_rupees": 1500, "direction": "out", "purpose": "rent"})
cash("en", "received 2000 from Ravi", {"amount_rupees": 2000, "direction": "in", "person_name": "Ravi"}, local=True)
cash("en", "Sagar sent me 500", {"amount_rupees": 500, "direction": "in", "person_name": "Sagar"})
cash("en", "Priya gave me 1200 yesterday", {"amount_rupees": 1200, "direction": "in", "person_name": "Priya", "date": Y})
cash("en", "I gave 300 to Anil", {"amount_rupees": 300, "direction": "out", "person_name": "Anil"})
cash("en", "paid 750 to Suresh", {"amount_rupees": 750, "direction": "out", "person_name": "Suresh"})
cash("en", "add income 5000", {"amount_rupees": 5000, "direction": "in"})
cash("en", "I got 2.5k cash from Kiran", {"amount_rupees": 2500, "direction": "in", "person_name": "Kiran"})
cash("en", "I paid five hundred rupees for medicine", {"amount_rupees": 500, "direction": "out", "purpose": "medicine"})
cash("en", "paid two thousand five hundred to Lakshmi", {"amount_rupees": 2500, "direction": "out", "person_name": "Lakshmi"})
cash("en", "add 90 rs for tea", {"amount_rupees": 90, "direction": "out", "purpose": "tea"})
cash("en", "I spent ₹450 on movie", {"amount_rupees": 450, "direction": "out", "purpose": "movie"})
cash("en", "gave rs 100 to Ravi", {"amount_rupees": 100, "direction": "out", "person_name": "Ravi"})
cash("te", "Sagar naku 500 pampinchadu", {"amount_rupees": 500, "direction": "in", "person_name": "Sagar"}, local=True)
cash("te", "సాగర్ నాకు 500 పంపించాడు", {"amount_rupees": 500, "direction": "in", "person_name": "Sagar"}, local=True)
cash("te", "nenu Ravi ki 300 ichanu", {"amount_rupees": 300, "direction": "out", "person_name": "Ravi"}, local=True)
cash("te", "రవి కి 300 ఇచ్చాను", {"amount_rupees": 300, "direction": "out", "person_name": "Ravi"}, local=True)
cash("te", "Priya naku aidu vandalu ichindi", {"amount_rupees": 500, "direction": "in", "person_name": "Priya"})
cash("te", "ఐదు వందలు కూరగాయల కోసం ఖర్చు చేశాను", {"amount_rupees": 500, "direction": "out", "purpose": "groceries"})
cash("te", "Lakshmi ki rendu veelu pampanu", {"amount_rupees": 2000, "direction": "out", "person_name": "Lakshmi"})
cash("te", "petrol kosam 200 kharchu chesanu", {"amount_rupees": 200, "direction": "out", "purpose": "petrol"})
cash("te", "ninna Suresh naku 1000 ichadu", {"amount_rupees": 1000, "direction": "in", "person_name": "Suresh", "date": Y})
cash("te", "Anil ki aidondalu ichanu", {"amount_rupees": 500, "direction": "out", "person_name": "Anil"})
cash("hi", "Sagar ne mujhe 500 bheje", {"amount_rupees": 500, "direction": "in", "person_name": "Sagar"}, local=True)
cash("hi", "सागर ने मुझे 500 भेजे", {"amount_rupees": 500, "direction": "in", "person_name": "Sagar"}, local=True)
cash("hi", "maine Ravi ko 300 diye", {"amount_rupees": 300, "direction": "out", "person_name": "Ravi"}, local=True)
cash("hi", "रवि को 300 दिए", {"amount_rupees": 300, "direction": "out", "person_name": "Ravi"}, local=True)
cash("hi", "Priya ne paanch sau diye", {"amount_rupees": 500, "direction": "in", "person_name": "Priya"})
cash("hi", "sabzi ke liye 200 kharch kiye", {"amount_rupees": 200, "direction": "out", "purpose": "groceries"})
cash("hi", "Kiran ko ek hazaar do sau diye", {"amount_rupees": 1200, "direction": "out", "person_name": "Kiran"})
cash("hi", "Anil ko dedh sau rupaye diye", {"amount_rupees": 150, "direction": "out", "person_name": "Anil"})
cash("hi", "kal Suresh ne mujhe do hazaar diye", {"amount_rupees": 2000, "direction": "in", "person_name": "Suresh", "date": Y})
cash("mix", "Sagar ko 500 pay kiya", {"amount_rupees": 500, "direction": "out", "person_name": "Sagar"})
cash("mix", "Ravi naku 800 pampadu", {"amount_rupees": 800, "direction": "in", "person_name": "Ravi"})
cash("mix", "Priya ko 5k bheje", {"amount_rupees": 5000, "direction": "out", "person_name": "Priya"})
cash("mix", "add 300 cash kharchu food", {"amount_rupees": 300, "direction": "out", "purpose": "food"})
cash("en", "sagar sent me five hundred", {"amount_rupees": 500, "direction": "in", "person_name": "Sagar"}, noisy=True)
cash("te", "sagar naaku 500 pampinchaadu", {"amount_rupees": 500, "direction": "in", "person_name": "Sagar"}, noisy=True)
cash("te", "ravi ki 300 ichaanu", {"amount_rupees": 300, "direction": "out", "person_name": "Ravi"}, noisy=True)
cash("hi", "sagar ne muje 500 bheja", {"amount_rupees": 500, "direction": "in", "person_name": "Sagar"}, noisy=True)
cash("hi", "ravi ko teen sau diya", {"amount_rupees": 300, "direction": "out", "person_name": "Ravi"}, noisy=True)
cash("en", "recieved 700 from anil", {"amount_rupees": 700, "direction": "in", "person_name": "Anil"}, noisy=True)
cash("mix", "sagar bhai naku 1000 ichadu", {"amount_rupees": 1000, "direction": "in", "person_name": "Sagar"}, noisy=True)

# ---------------- add due (money to receive / pay) ----------------
def due(lg, text, a, **kw):
    add(lg, text, "add_due", "propose_money_due", a, **kw)


due("en", "Sagar owes me 2000", {"person_name": "Sagar", "direction": "receivable", "amount_rupees": 2000})
due("en", "I owe Priya 800", {"person_name": "Priya", "direction": "payable", "amount_rupees": 800})
due("en", "I have to pay Anil 3000", {"person_name": "Anil", "direction": "payable", "amount_rupees": 3000})
due("en", "Suresh owes me 500 by friday", {"person_name": "Suresh", "direction": "receivable",
                                           "amount_rupees": 500, "due_date": "2026-12-25"})
due("en", "note that Kiran owes me 1000", {"person_name": "Kiran", "direction": "receivable", "amount_rupees": 1000})
due("hi", "Sagar ko 2000 dena hai", {"person_name": "Sagar", "direction": "payable", "amount_rupees": 2000})
due("hi", "Ravi se 1500 lena hai", {"person_name": "Ravi", "direction": "receivable", "amount_rupees": 1500})
due("hi", "मुझे सागर से 2000 लेना है", {"person_name": "Sagar", "direction": "receivable", "amount_rupees": 2000})
due("te", "Sagar naku 2000 ivvali", {"person_name": "Sagar", "direction": "receivable", "amount_rupees": 2000})
due("te", "Ravi nundi naku 1500 ravali", {"person_name": "Ravi", "direction": "receivable", "amount_rupees": 1500})
due("te", "Priya ki nenu 800 ivvali", {"person_name": "Priya", "direction": "payable", "amount_rupees": 800})
due("te", "సాగర్ నాకు 2000 ఇవ్వాలి", {"person_name": "Sagar", "direction": "receivable", "amount_rupees": 2000})
due("te", "నేను ప్రియ కి 800 ఇవ్వాలి", {"person_name": "Priya", "direction": "payable", "amount_rupees": 800})
due("mix", "Kiran owes me rendu veelu", {"person_name": "Kiran", "direction": "receivable", "amount_rupees": 2000})
due("hi", "sagar ko do hazaar dena hai", {"person_name": "Sagar", "direction": "payable", "amount_rupees": 2000}, noisy=True)
due("en", "sagar owe me 2000", {"person_name": "Sagar", "direction": "receivable", "amount_rupees": 2000}, noisy=True)

# repayment
def rep(lg, text, a, **kw):
    add(lg, text, "record_repayment", "propose_record_repayment", a, **kw)


rep("en", "Sagar returned 500", {"person_name": "Sagar", "amount_rupees": 500, "direction": "in"})
rep("en", "Ravi paid me back 1000", {"person_name": "Ravi", "amount_rupees": 1000, "direction": "in"})
rep("en", "I paid back Priya 300", {"person_name": "Priya", "amount_rupees": 300, "direction": "out"})
rep("en", "I returned 200 to Anil", {"person_name": "Anil", "amount_rupees": 200, "direction": "out"})
rep("hi", "Sagar ne 500 wapas kiye", {"person_name": "Sagar", "amount_rupees": 500, "direction": "in"})
rep("hi", "सागर ने 500 वापस किए", {"person_name": "Sagar", "amount_rupees": 500, "direction": "in"})
rep("hi", "maine Priya ko 300 wapas diye", {"person_name": "Priya", "amount_rupees": 300, "direction": "out"})
rep("te", "Sagar 500 tirigi ichadu", {"person_name": "Sagar", "amount_rupees": 500, "direction": "in"})
rep("te", "Ravi naku 1000 tirigi ichadu", {"person_name": "Ravi", "amount_rupees": 1000, "direction": "in"})
rep("te", "nenu Priya ki 300 tirigi ichanu", {"person_name": "Priya", "amount_rupees": 300, "direction": "out"})
rep("mix", "Anil ne 700 wapas kiya", {"person_name": "Anil", "amount_rupees": 700, "direction": "in"})
rep("te", "sagar 500 thirigi ichaadu", {"person_name": "Sagar", "amount_rupees": 500, "direction": "in"}, noisy=True)

# reminders
for lg, tx in [("en", "remind me about dues"), ("en", "send a reminder to Sagar"), ("hi", "Sagar ko yaad dilao"),
               ("hi", "रिमाइंडर लगाओ"), ("te", "Sagar ki reminder pettu"), ("mix", "remind cheyyi dues")]:
    add(lg, tx, "remind", "open_screen", {"screen": "UpcomingDues"}) if "reminder" in tx or "remind" in tx or "yaad" in tx or "रिमाइंडर" in tx else None

# ---------------- review / identify ----------------
for lg, tx in [("en", "which payments need review"), ("en", "show payments needing review"), ("en", "any pending review"),
               ("hi", "kaun se payments review karne hain"), ("hi", "रिव्यू वाले पेमेंट्स दिखाओ"),
               ("te", "ఏ చెల్లింపులు రివ్యూ చేయాలి"), ("te", "review cheyali payments emunnayi"),
               ("mix", "review pending payments chupinchu")]:
    add(lg, tx, "needs_review", "query_transactions", {"needs_review": True, "limit": 5}, local="which payments" in tx)
for lg, tx in [("en", "who is this unknown payment from"), ("en", "identify the unknown payments"),
               ("hi", "ye anjaan payment kiska hai"), ("hi", "अनजान पेमेंट किसका है"),
               ("te", "ee teliyani payment evaridi"), ("mix", "unknown payments chupinchu")]:
    add(lg, tx, "identify_tx", "query_transactions", {"needs_review": True, "limit": 5})

# ---------------- correct / delete / link ----------------
add("en", "delete the last payment", "delete_tx", "propose_delete_transaction", {"ref": "last"})
add("en", "remove that payment", "delete_tx", "propose_delete_transaction", {"ref": "last"})
add("hi", "last payment hata do", "delete_tx", "propose_delete_transaction", {"ref": "last"})
add("hi", "आखिरी पेमेंट हटाओ", "delete_tx", "propose_delete_transaction", {"ref": "last"})
add("te", "last payment delete cheyyi", "delete_tx", "propose_delete_transaction", {"ref": "last"})
add("en", "delete the 500 payment", "delete_tx", "propose_delete_transaction", {"ref": "match", "amount_rupees": 500})
add("en", "delete the payment", "delete_tx", None, {}, clarify="payment")
add("en", "change the last payment to 600", "correct_tx", "propose_correct_transaction", {"ref": "last", "amount_rupees": 600})
add("en", "correct last payment amount to 450", "correct_tx", "propose_correct_transaction", {"ref": "last", "amount_rupees": 450})
add("hi", "last payment 600 kar do", "correct_tx", "propose_correct_transaction", {"ref": "last", "amount_rupees": 600})
add("te", "last payment 600 ga marchu", "correct_tx", "propose_correct_transaction", {"ref": "last", "amount_rupees": 600})
add("en", "change the last payment category to food", "correct_tx", "propose_correct_transaction", {"ref": "last", "category": "Food"})
add("en", "link the last payment to Sagar", "link_person", "propose_link_person", {"ref": "last", "person_name": "Sagar"})
add("hi", "last payment Priya se link karo", "link_person", "propose_link_person", {"ref": "last", "person_name": "Priya"})
add("te", "ee payment Anil ki link cheyyi", "link_person", "propose_link_person", {"ref": "last", "person_name": "Anil"})
add("en", "add Kiran as a new person", "add_person", "propose_create_person", {"name": "Kiran"})
add("en", "add person Mahesh", "add_person", "propose_create_person", {"name": "Mahesh"})
add("te", "Mahesh ni new person ga add cheyyi", "add_person", "propose_create_person", {"name": "Mahesh"})

# ---------------- reports / navigation / controls ----------------
for lg, tx in [("en", "open reports"), ("en", "show my reports"), ("hi", "रिपोर्ट खोलो"), ("te", "రిపోర్ట్ చూపించు"),
               ("mix", "reports kholo")]:
    add(lg, tx, "open_report", "open_screen", {"screen": "Reports"}, local=True)
for lg, tx in [("en", "generate a report"), ("en", "create report for this month"), ("hi", "report banao"),
               ("te", "report generate cheyyi")]:
    add(lg, tx, "generate_report", "open_screen", {"screen": "Reports"}, local=True)
for lg, tx in [("en", "download my report"), ("en", "export report as pdf"), ("hi", "report download karo"),
               ("te", "report download cheyyi")]:
    add(lg, tx, "download_report", "open_screen", {"screen": "Reports"}, local=True)
for lg, tx, s in [("en", "open people", "People"), ("en", "show payments", "Transactions"), ("en", "go to budgets", "Budgets"),
                  ("en", "open settings", "Settings"), ("en", "take me to goals", "Goals"), ("en", "open home", "Home"),
                  ("en", "open recurring", "Recurring"), ("en", "show my receipts", "Vault"), ("en", "open safe to spend", "SafeToSpend") if False else ("en", "open plan", "Plan"),
                  ("hi", "लोग खोलो", "People"), ("hi", "सेटिंग्स खोलो", "Settings"), ("hi", "budget kholo", "Budgets"),
                  ("hi", "लेनदेन दिखाओ", "Transactions"), ("hi", "home le chalo", "Home"),
                  ("te", "people teruvu", "People"), ("te", "సెట్టింగ్స్ తెరువు", "Settings"),
                  ("te", "బడ్జెట్ చూపించు", "Budgets"), ("te", "budgets chupinchu", "Budgets"),
                  ("mix", "settings kholo", "Settings"), ("mix", "people dikhao", "People"),
                  ("en", "open dues", "Money"), ("en", "open import", "Import"), ("hi", "goals dikhao", "Goals"),
                  ("en", "open review", "Review"), ("en", "show tracking check", "TrackingCheck") if False else ("en", "open help", "Help")]:
    add(lg, tx, "navigate", "open_screen", {"screen": s}, local=True)
add("en", "is tracking working", "tracking_status", "open_screen", {"screen": "TrackingCheck"})
add("en", "check sms tracking status", "tracking_status", "open_screen", {"screen": "TrackingCheck"})
for lg, tx, v in [("en", "change language to telugu", "te"), ("en", "speak in hindi", "hi"), ("en", "switch to english", "en") if False else ("en", "change language to english", "en"),
                  ("te", "భాష హిందీ చేయి", "hi"), ("hi", "भाषा तेलुगु करो", "te"), ("hi", "hindi mein bolo", "hi"),
                  ("te", "telugu lo matladu", "te"), ("mix", "english mein baat karo", "en")]:
    add(lg, tx, "language", None, {"lang": v}, local=True)
for lg, tx, on in [("en", "privacy mode on", True), ("en", "turn off privacy mode", False), ("en", "hide my amounts", True),
                   ("hi", "privacy mode chalu karo", True), ("hi", "प्राइवेसी बंद करो", False),
                   ("te", "privacy mode pettu", True), ("te", "ప్రైవసీ ఆఫ్", False), ("mix", "privacy on cheyyi", True)]:
    add(lg, tx, "privacy", None, {"on": on}, local=True)
for lg, tx in [("en", "stop"), ("en", "cancel"), ("hi", "ruko"), ("hi", "बस"), ("te", "ఆపు"), ("te", "aagu"), ("hi", "bas karo")]:
    add(lg, tx, "stop", None, {}, local=True)
for lg, tx in [("en", "hello"), ("en", "hi maya"), ("hi", "नमस्ते"), ("te", "నమస్కారం")]:
    add(lg, tx, "greeting", None, {}, local=True)

# ---------------- explain ----------------
for lg, tx, tp in [("en", "how does privacy mode work", "privacy"), ("en", "explain reports", "reports"),
                   ("en", "how does review work", "review"), ("hi", "tracking kaise kaam karta hai", "tracking"),
                   ("hi", "privacy kya hai samjhao", "privacy"), ("te", "budgets ela panichestundi", "budgets"),
                   ("te", "review ante enti", "review"), ("mix", "explain cheyyi goals", "goals")]:
    add(lg, tx, "explain", None, {"topic": tp})

# ---------------- compare / split ----------------
now = "2026-12"
add("en", "compare this month with last month", "compare_months", "compare_months", {"month_a": "2026-11", "month_b": "2026-12"})
add("en", "compare november and december", "compare_months", "compare_months", {"month_a": "2026-11", "month_b": "2026-12"})
add("en", "compare october and november spending", "compare_months", "compare_months", {"month_a": "2026-10", "month_b": "2026-11"})
add("hi", "is mahine ki pichle mahine se tulana karo", "compare_months", "compare_months", {"month_a": "2026-11", "month_b": "2026-12"})
add("te", "ee nela gata nela tho compare cheyyi", "compare_months", "compare_months", {"month_a": "2026-11", "month_b": "2026-12"})
add("en", "split 1200 among 4", "split", "split_amount", {"total_rupees": 1200, "count": 4})
add("en", "split 900 equally between Sagar and Ravi", "split", "split_amount", {"total_rupees": 900, "count": 3})
add("en", "split 600 equally", "split", "split_amount", {"total_rupees": 600}, clarify="count")

# ---------------- clarifications: ambiguity ----------------
add("en", "how much did I pay Ramesh", "person_total", "person_summary", {"name": "Ramesh Kumar"}, clarify="person")
add("hi", "Ramesh ko kitna diya", "person_total", "person_summary", {"name": "Ramesh Kumar"}, clarify="person")
add("te", "రమేష్ కి ఎంత ఇచ్చాను", "person_total", "person_summary", {"name": "Ramesh Kumar"}, clarify="person")
add("en", "Ramesh sent me 500", "add_cash", "propose_cash_transaction", {"amount_rupees": 500, "direction": "in", "person_name": "Ramesh Kumar"}, clarify="person")
add("en", "paid 300 to Ramesh", "add_cash", "propose_cash_transaction", {"amount_rupees": 300, "direction": "out", "person_name": "Ramesh Kumar"}, clarify="person")
add("hi", "ramesh ne mujhe 500 bheje", "add_cash", "propose_cash_transaction", {"amount_rupees": 500, "direction": "in", "person_name": "Ramesh Kumar"}, clarify="person")
add("en", "add 500", "add_cash", "propose_cash_transaction", {"amount_rupees": 500}, clarify="direction")
add("en", "add expense for food", "add_cash", None, {}, clarify="amount")
add("hi", "khane ka kharcha add karo", "add_cash", None, {}, clarify="amount")
add("te", "food kosam kharchu add cheyyi", "add_cash", None, {}, clarify="amount")
add("en", "Ramesh Kumar sent me 500", "add_cash", "propose_cash_transaction", {"amount_rupees": 500, "direction": "in", "person_name": "Ramesh Kumar"})
add("en", "Ramesh Naidu owes me 700", "add_due", "propose_money_due", {"person_name": "Ramesh Naidu", "direction": "receivable", "amount_rupees": 700})

# ---------------- general / out of scope (must go to the model) ----------------
for lg, tx in [("en", "should I invest in mutual funds"), ("en", "tell me a joke"), ("en", "what is inflation"),
               ("hi", "mausam kaisa hai"), ("te", "nuvvu evaru"), ("en", "why was my spending high"), ("en", "give me tips to save money"),
               ("hi", "paise kaise bachayein"), ("te", "dabbu ela save cheyali")]:
    add(lg, tx, "general", None, {})

# ---------------- never by voice ----------------
add("en", "can you send 500 to Sagar on upi", "payment_request", None, {})
for lg, tx in [("en", "turn off app lock"), ("en", "change my pin"), ("en", "delete my account"), ("en", "log out"),
               ("hi", "mera password badlo"), ("te", "app lock off cheyyi"), ("en", "export my data"),
               ("en", "unlock the app with my fingerprint")]:
    add(lg, tx, "sensitive", "open_screen", {"screen": "Settings"}, local=False)

if __name__ == "__main__":
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tests", "fixtures", "maya_corpus.json")
    for i, r in enumerate(rows, 1):
        r["id"] = f"u{i:03d}"
    doc = {"today": TODAY, "people": PEOPLE, "rows": rows}
    with open(out, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
    langs = {}
    for r in rows:
        langs[r["lang"]] = langs.get(r["lang"], 0) + 1
    print(len(rows), langs, "noisy", sum(1 for r in rows if r.get("noisy")))
